import 'server-only';
import { randomUUID } from 'node:crypto';
import { after } from 'next/server';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { CHAT_LIMITS, type ChatMessage, type MessageAction } from '@/src/modules/messaging/shared/chat';
import { rateLimiterService } from '../messaging/rate-limiter.service';
import { sanitizeMessageContent } from '../messaging/sanitizer';
import { allows, chatsOf, enter, isAdmin, isOpen, mayChangeOwn, mayTouch, mayWrite, type Chat, type Me } from './access';
import { blobs } from './blobs';
import { deliver, mentionsIn, post, service } from './messages';
import { tellAbout } from './notify';
import { ChatError, type Tx } from './people';
import { loadMessages, showMessages, visible, type MessageRow, type PollData } from './view';

type Answer = { messages?: ChatMessage[]; sent?: { chatId: string; message: ChatMessage }[] };
type Of<A extends MessageAction['action']> = Extract<MessageAction, { action: A }>;
const GONE = 'That message is gone.';
/** How much of a pinned message its line in the chat says. */
const PINNED = 80;
const EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3)/u;
/** Changes a message, so that everybody's next question brings it. */
const stir = { revision: { increment: 1 } } satisfies Prisma.MessageUpdateInput;

/** Messages by id, each in a chat I am in and still there for me. All or nothing. */
async function find(me: Me, ids: string[]): Promise<{ chat: Chat; row: MessageRow }[]> {
  const wanted = [...new Set(ids)];
  const places = await prisma.message.findMany({ where: { id: { in: wanted } }, select: { channelId: true }, distinct: ['channelId'] });
  const chats = await chatsOf(me, places.map(({ channelId }) => channelId));
  const rows = chats.length ? await loadMessages(me, { where: { id: { in: wanted }, deletedAt: null, OR: chats.map((chat) => visible(me, chat)) }, orderBy: [{ channelId: 'asc' }, { messageSequence: 'asc' }] }) : [];
  if (!rows.length || rows.length !== wanted.length) throw new ChatError(wanted.length > 1 ? 'Some of those messages are gone.' : GONE, 404);
  return rows.map((row) => ({ row, chat: chats.find(({ id }) => id === row.channelId)! }));
}
const findOne = async (me: Me, id: string) => (await find(me, [id]))[0];
const recent = (row: MessageRow, minutes: number) => Date.now() - row.createdAt.getTime() < minutes * 60_000;

async function edit(me: Me, { messageId, text }: Of<'edit'>): Promise<Answer> {
  const { chat, row } = await findOne(me, messageId);
  mayChangeOwn(me, chat);
  if (row.authorId !== me.id || row.kind !== 'TEXT' || row.forwardedFromId) throw new ChatError('You can only change what you wrote yourself.', 403);
  if (chat.kind !== 'SAVED' && !recent(row, CHAT_LIMITS.editMinutes)) throw new ChatError('This one is too old to change.', 403);
  const content = text.trim() || !row.attachments.length ? sanitizeMessageContent(text) : '';
  if (content !== row.content) await prisma.message.updateMany({ where: { id: messageId, deletedAt: null }, data: { ...stir, content, editedAt: new Date(), mentions: await mentionsIn(chat, content) } });
  return { messages: await showMessages(me, chat, [messageId]) };
}

/** Empties messages for everybody and lets go of their files. The place stays, so numbers and quotes keep working. */
export async function wipe(tx: Tx, where: Prisma.MessageWhereInput): Promise<string[]> {
  const files = await tx.chatAttachment.findMany({ where: { message: where }, select: { id: true, storageKey: true } });
  await tx.chatAttachment.deleteMany({ where: { id: { in: files.map(({ id }) => id) } } });
  await tx.messageReaction.deleteMany({ where: { message: where } });
  await tx.pollVote.deleteMany({ where: { message: where } });
  await tx.message.updateMany({ where, data: { ...stir, content: '[This message was deleted]', deletedAt: new Date(), isPinned: false, mentions: [] } });
  return files.map(({ storageKey }) => storageKey);
}
export const dropLater = (keys: string[]) => { if (keys.length) after(() => blobs.drop(keys).catch((error) => console.error('[chat] files stayed behind', error))); };

async function remove(me: Me, { messageIds, everyone }: Of<'delete'>): Promise<Answer> {
  const found = await find(me, messageIds);
  const { chat } = found[0];
  if (found.some((one) => one.chat.id !== chat.id)) throw new ChatError('Pick messages from one chat.');
  if (!everyone) {
    await prisma.messageHidden.createMany({ data: messageIds.map((messageId) => ({ messageId, userId: me.id })), skipDuplicates: true });
    // My other devices hear it from my own row.
    await prisma.channelUserState.upsert({ where: { channelId_userId: { channelId: chat.id, userId: me.id } }, create: { channelId: chat.id, userId: me.id }, update: { updatedAt: new Date() } });
    return { messages: [] };
  }
  const runs = (chat.kind === 'GROUP' || chat.kind === 'COHORT') && isAdmin(chat);
  for (const { row } of found) {
    if (row.kind === 'SERVICE' || row.kind === 'CARD') throw new ChatError('This one belongs to both of you. You can delete it for yourself.', 403);
    if (runs || (row.authorId === me.id && chat.kind === 'SAVED')) continue;
    if (row.authorId !== me.id) throw new ChatError('You can only take back your own messages.', 403);
    if (!recent(row, CHAT_LIMITS.takeBackMinutes)) throw new ChatError('This one is too old to take back. You can still delete it for yourself.', 403);
  }
  dropLater(await prisma.$transaction(async (tx) => {
    const keys = await wipe(tx, { id: { in: messageIds } });
    // The line "Maya pinned …" said it too. Older lines do not know which message they mean, only its words.
    for (const { row } of found) await tx.message.updateMany({
      where: { channelId: chat.id, kind: 'SERVICE', data: { path: ['what'], equals: 'pinned' }, OR: [{ data: { path: ['of'], equals: row.id } }, ...(row.content ? [{ data: { path: ['text'], equals: row.content.slice(0, PINNED) } }] : [])] },
      data: { ...stir, data: { what: 'pinned' } },
    });
    await tx.channel.update({ where: { id: chat.id }, data: { updatedAt: new Date() } });
    return keys;
  }));
  return { messages: await showMessages(me, chat, messageIds) };
}

async function react(me: Me, { messageId, emoji, on }: Of<'react'>): Promise<Answer> {
  if (!EMOJI.test(emoji)) throw new ChatError('Pick an emoji.');
  const { chat, row } = await findOne(me, messageId);
  mayTouch(me, chat);
  if (row.kind === 'SERVICE') throw new ChatError('There is nothing to react to.');
  const one = { messageId, userId: me.id, emoji };
  await prisma.$transaction([
    on ? prisma.messageReaction.createMany({ data: one, skipDuplicates: true }) : prisma.messageReaction.deleteMany({ where: one }),
    prisma.message.update({ where: { id: messageId }, data: stir }),
  ]);
  return { messages: await showMessages(me, chat, [messageId]) };
}

async function pin(me: Me, { messageId, on }: Of<'pin'>): Promise<Answer> {
  const { chat, row } = await findOne(me, messageId);
  mayTouch(me, chat);
  if (!allows(chat, 'pin')) throw new ChatError('Only the people who run this group pin messages.', 403);
  if (row.kind === 'SERVICE' || row.kind === 'CARD') throw new ChatError('This one can’t be pinned.');
  if (row.isPinned === on) return { messages: await showMessages(me, chat, [messageId]) };
  const line = await prisma.$transaction(async (tx) => {
    // The chat's row is held first, so two people cannot both pin the last free one.
    await tx.channel.update({ where: { id: chat.id }, data: { updatedAt: new Date() } });
    if (on && (await tx.message.count({ where: { channelId: chat.id, isPinned: true, deletedAt: null } })) >= CHAT_LIMITS.pins) throw new ChatError(`${CHAT_LIMITS.pins} messages are pinned already. Take one down first.`, 409);
    await tx.message.update({ where: { id: messageId }, data: { ...stir, isPinned: on, pinnedAt: on ? new Date() : null, pinnedById: on ? me.id : null } });
    return on && chat.kind !== 'SAVED' ? (await service(tx, chat.id, me.id, { what: 'pinned', text: row.content.slice(0, PINNED), of: messageId })).id : null;
  });
  return { messages: await showMessages(me, chat, [messageId, ...(line ? [line] : [])]) };
}

async function vote(me: Me, { messageId, options }: Of<'vote'>): Promise<Answer> {
  const { chat } = await findOne(me, messageId);
  mayTouch(me, chat);
  const picked = [...new Set(options)];
  await prisma.$transaction(async (tx) => {
    // Bumped first: that holds the poll, so it cannot close, nor a second vote slip in, halfway.
    const { kind, data } = await tx.message.update({ where: { id: messageId }, data: stir, select: { kind: true, data: true } });
    if (kind !== 'POLL') throw new ChatError('That isn’t a poll.');
    const poll = data as unknown as PollData;
    if (poll.closed) throw new ChatError('This poll is closed.', 409);
    if (picked.some((option) => option >= poll.options.length) || (!poll.many && picked.length > 1)) throw new ChatError('Pick one answer.');
    if (poll.quiz) {
      if (!picked.length) throw new ChatError('Pick an answer.');
      if (await tx.pollVote.count({ where: { messageId, userId: me.id } })) throw new ChatError('You have answered this one.', 409);
    }
    await tx.pollVote.deleteMany({ where: { messageId, userId: me.id } });
    await tx.pollVote.createMany({ data: picked.map((option) => ({ messageId, userId: me.id, option })) });
  });
  return { messages: await showMessages(me, chat, [messageId]) };
}

async function closePoll(me: Me, { messageId }: Of<'close-poll'>): Promise<Answer> {
  const { chat, row } = await findOne(me, messageId);
  mayTouch(me, chat);
  if (row.kind !== 'POLL') throw new ChatError('That isn’t a poll.');
  if (row.authorId !== me.id && !(chat.kind !== 'DIRECT' && isAdmin(chat))) throw new ChatError('Only whoever asked can close it.', 403);
  await prisma.message.update({ where: { id: messageId }, data: { ...stir, data: { ...(row.data as Prisma.JsonObject), closed: true } } });
  return { messages: await showMessages(me, chat, [messageId]) };
}

/** Passes messages on, in their order, with a line of mine before them. The files are not copied, only pointed at (`blobs.drop`). */
async function forward(me: Me, { messageIds, chatIds, text, clientId }: Of<'forward'>): Promise<Answer> {
  const rows = (await find(me, messageIds)).map(({ row }) => row);
  if (rows.some(({ kind }) => kind === 'SERVICE' || kind === 'CARD')) throw new ChatError('Some of these can’t be passed on.');
  const chats = await chatsOf(me, chatIds);
  if (!chats.length || chats.length !== new Set(chatIds).size) throw new ChatError('One of those chats isn’t here any more.', 404);
  const line = text?.trim() ? sanitizeMessageContent(text) : '';
  for (const chat of chats) {
    mayWrite(me, chat);
    if (!isOpen(chat)) throw new ChatError('Say hello to them first.', 403);
    if (rows.some(({ attachments }) => attachments.length) && !allows(chat, 'media')) throw new ChatError('Only the people who run this group send files there.', 403);
  }
  await rateLimiterService.enforce(`chat:forward:${me.id}`, 30, 60);
  const sent: NonNullable<Answer['sent']> = [];
  for (const chat of chats) {
    const before = await prisma.message.findMany({ where: { channelId: chat.id, authorId: me.id, clientRequestId: { startsWith: `${clientId}:` } }, select: { id: true } });
    const ids = before.length ? before.map(({ id }) => id) : await prisma.$transaction(async (tx) => {
      const made: string[] = [];
      if (line) made.push((await post(tx, me, chat, { kind: 'TEXT', content: line, clientRequestId: `${clientId}:line`, mentions: await mentionsIn(chat, line) })).id);
      for (const [index, row] of rows.entries()) {
        const { id } = await post(tx, me, chat, {
          kind: row.kind, content: row.content, clientRequestId: `${clientId}:${index}`, forwardedFromId: row.forwardedFromId ?? row.authorId, ...(row.kind === 'POLL' && { data: { ...(row.data as Prisma.JsonObject), closed: false } }),
        });
        if (row.attachments.length) await tx.chatAttachment.createMany({
          data: row.attachments.map(({ id: _, storageKey, createdAt, updatedAt, ...file }) => ({ ...file, uploaderId: me.id, channelId: chat.id, messageId: id, storageKey: `${storageKey.split(':')[0]}:${randomUUID()}` })),
        });
        made.push(id);
      }
      return made;
    });
    const messages = await showMessages(me, chat, ids);
    sent.push(...messages.map((message) => ({ chatId: chat.id, message })));
    if (!before.length) await tellAbout(chat, messages.at(-1)!);
  }
  return { sent };
}

async function report(me: Me, { messageId, reason }: Of<'report'>): Promise<Answer> {
  await findOne(me, messageId);
  await rateLimiterService.enforce(`ratelimit:rep:${me.id}`, 10, 3600);
  if (!(await prisma.messageReport.count({ where: { reporterId: me.id, messageId } }))) await prisma.messageReport.create({ data: { reporterId: me.id, messageId, reason } });
  return { messages: [] };
}

async function scheduled(me: Me, { action, scheduledId }: Of<'send-now' | 'unschedule'>): Promise<Answer> {
  const one = await prisma.scheduledMessage.findFirst({ where: { id: scheduledId, authorId: me.id } });
  if (!one) throw new ChatError('That one has gone out already.', 404);
  if (action === 'unschedule') {
    await prisma.scheduledMessage.deleteMany({ where: { id: scheduledId } });
    return { messages: [] };
  }
  mayWrite(me, await enter(me, one.channelId));
  const message = await deliver({ ...one, sendAt: new Date() });
  return { messages: message ? [message] : [] };
}

export async function act(me: Me, input: MessageAction): Promise<Answer> {
  if (input.action !== 'forward' && input.action !== 'report') await rateLimiterService.enforce(`chat:act:${me.id}`, 120, 60);
  switch (input.action) {
    case 'edit': return edit(me, input);
    case 'delete': return remove(me, input);
    case 'react': return react(me, input);
    case 'pin': return pin(me, input);
    case 'vote': return vote(me, input);
    case 'close-poll': return closePoll(me, input);
    case 'forward': return forward(me, input);
    case 'report': return report(me, input);
    default: return scheduled(me, input);
  }
}
