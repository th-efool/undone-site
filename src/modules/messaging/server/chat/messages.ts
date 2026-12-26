import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { appendMessage, chatUnder, savedKey } from '@/src/server/infrastructure/db/postgres/repositories/chatCards.repo';
import { CHAT_LIMITS, type ChatMessage, type MessagePage, type SendBody } from '@/src/modules/messaging/shared/chat';
import { rateLimiterService } from '../messaging/rate-limiter.service';
import { sanitizeMessageContent } from '../messaging/sanitizer';
import { allows, asksMe, chatsOf, closed, enter, insiders, isOpen, mayWrite, pending, type Chat, type Me } from './access';
import { tellAbout } from './notify';
import { ChatError, type Tx } from './people';
import { loadMessages, showMessages, toMessages, visible, type PollData, type ServiceData } from './view';

const PAGE = 40;
const DAY = 86_400_000;
const unique = <T>(values: T[]) => [...new Set(values)];

export async function page(me: Me, chatId: string, { before, after, around }: { before?: number; after?: number; around?: number }): Promise<MessagePage> {
  await deliverDue([chatId]);
  const chat = await enter(me, chatId);
  const older = (lte: number | undefined, take: number) => loadMessages(me, { where: visible(me, chat, lte === undefined ? {} : { lte }), orderBy: { messageSequence: 'desc' }, take: take + 1 });
  const newer = (gt: number, take: number) => loadMessages(me, { where: visible(me, chat, { gt }), orderBy: { messageSequence: 'asc' }, take: take + 1 });
  const half = PAGE / 2;
  const [up, down] = after !== undefined ? [[], await newer(after, PAGE)]
    : around !== undefined ? await Promise.all([older(around, half), newer(around, half)])
      : [await older(before === undefined ? undefined : before - 1, PAGE), []];
  const [top, bottom] = around === undefined ? [PAGE, PAGE] : [half, half];
  return {
    messages: await toMessages(me, chat, [...up.slice(0, top).reverse(), ...down.slice(0, bottom)]),
    older: after !== undefined ? after > chat.floor : up.length > top, newer: before !== undefined || down.length > bottom, readSeq: chat.read,
  };
}

/** Members a text mentions by @name. */
export async function mentionsIn(chat: Chat, text: string): Promise<string[]> {
  const names = unique([...text.matchAll(/(?:^|[^\w@])@([a-zA-Z0-9_-]{2,40})/g)].map(([, name]) => name.toLowerCase())).slice(0, 50);
  if (!names.length || chat.kind === 'SAVED') return [];
  return (await prisma.user.findMany({ where: { username: { in: names, mode: 'insensitive' }, ...insiders(chat) }, select: { id: true } })).map(({ id }) => id);
}

/** A line about the group itself, such as "Lena left". */
export const service = (tx: Tx, chatId: string, authorId: string, data: ServiceData) =>
  appendMessage(tx, chatId, { authorId, kind: 'SERVICE', content: '', data: data as unknown as Prisma.InputJsonObject });

export type Post = Omit<Prisma.MessageUncheckedCreateInput, 'channelId' | 'messageSequence' | 'authorId'>;
/** Writes a message of mine. Whether I still ask, or may now talk, is settled while the chat's row is held, so two quick first messages are not both let through. */
export async function post(tx: Tx, me: Me, chat: Chat, message: Post, files: string[] = [], options?: { read: boolean }) {
  const created = await appendMessage(tx, chat.id, { ...message, authorId: me.id }, options);
  if (chat.kind === 'DIRECT') {
    const { askedId, declinedAt } = await tx.conversation.findUniqueOrThrow({ where: { id: chat.conversationId! }, select: { askedId: true, declinedAt: true } });
    if ((created.messageSequence === 1 || (declinedAt && !askedId)) && !chat.friend && !chat.followsMe) {
      if (message.kind !== 'TEXT' || files.length || message.forwardedFromId) throw new ChatError('Your first message can only be words.', 403);
      await tx.conversation.update({ where: { id: chat.conversationId! }, data: { askedId: chat.other, declinedAt: null } });
    } else if (askedId === chat.other && pending({ ...chat, askedId })) throw new ChatError('You can write more once they say yes.', 403);
    // Writing back is a yes; so is following each other.
    else if (askedId || declinedAt) await tx.conversation.update({ where: { id: chat.conversationId! }, data: { askedId: null, declinedAt: null } });
  }
  if (files.length) {
    const { count } = await tx.chatAttachment.updateMany({ where: { id: { in: files }, uploaderId: me.id, channelId: chat.id, messageId: null, status: 'READY' }, data: { messageId: created.id } });
    if (count !== files.length) throw new ChatError('One of the files didn’t arrive. Add it again.');
  }
  return created;
}

const pollData = ({ question, options, hidden, many, quiz }: NonNullable<SendBody['poll']>): PollData => {
  if (quiz && (many || quiz.right >= options.length)) throw new ChatError('A quiz has one right answer.');
  if (unique(options).length !== options.length) throw new ChatError('Two of the answers are the same.');
  return { question, options, hidden, many, quiz: quiz ? { right: quiz.right, why: quiz.why || null } : null, closed: false };
};

export async function send(me: Me, chatId: string, body: SendBody): Promise<ChatMessage | { scheduled: { id: string; text: string; sendAt: string } }> {
  const chat = await enter(me, chatId);
  const known = () => prisma.message.findUnique({ where: { channelId_authorId_clientRequestId: { channelId: chatId, authorId: me.id, clientRequestId: body.clientId } }, select: { id: true } });
  const show = async (id: string) => (await showMessages(me, chat, [id]))[0];
  // Sent before, only the answer got lost.
  const before = await known();
  if (before) return show(before.id);

  mayWrite(me, chat);
  const { voice, poll } = body;
  const files = unique(body.files ?? []);
  if ((files.length || voice) && !allows(chat, 'media')) throw new ChatError('Only the people who run this group send files here.', 403);
  if (Number(files.length > 0) + Number(Boolean(voice)) + Number(Boolean(poll)) > 1) throw new ChatError('Send those one at a time.');
  const text = body.text?.trim() || !(files.length || voice || poll) ? sanitizeMessageContent(body.text ?? '') : '';
  if (text.length > CHAT_LIMITS.text) throw new ChatError('That is too long for one message.');
  if (body.sendAt) return schedule(me, chat, { text, sendAt: new Date(body.sendAt), silent: Boolean(body.silent), plain: !files.length && !voice && !poll });
  if (body.replyTo && !(await prisma.message.count({ where: { ...visible(me, chat), id: body.replyTo, deletedAt: null, kind: { not: 'SERVICE' } } }))) throw new ChatError('The message you answer is gone.', 409);
  if (voice && !(await prisma.chatAttachment.count({ where: { id: voice, mediaType: { startsWith: 'audio/' }, seconds: { not: null } } }))) throw new ChatError('That recording didn’t arrive. Try again.');

  await rateLimiterService.enforce(`chat:send:${me.id}`, 60, 60);
  if (!isOpen(chat)) await rateLimiterService.enforce(`chat:ask:${me.id}`, 10, 86_400);
  const mentions = await mentionsIn(chat, text);
  let id: string;
  try {
    ({ id } = await prisma.$transaction((tx) => post(tx, me, chat, {
      kind: voice ? 'VOICE' : poll ? 'POLL' : 'TEXT', content: poll ? poll.question : text, clientRequestId: body.clientId, replyToId: body.replyTo ?? null, mentions, silent: body.silent ?? false,
      ...(poll && { data: pollData(poll) as unknown as Prisma.InputJsonObject }),
    }, voice ? [voice] : files)));
  } catch (error) {
    // The same message twice at once: one of them won.
    const won = (error as { code?: string }).code === 'P2002' && (await known());
    if (!won) throw error;
    return show(won.id);
  }
  // What this message changed: it may be the question itself, or the yes.
  const now = await enter(me, chatId);
  const message = (await showMessages(me, now, [id]))[0];
  await tellAbout(now, message);
  return message;
}

async function schedule(me: Me, chat: Chat, { text, sendAt, silent, plain }: { text: string; sendAt: Date; silent: boolean; plain: boolean }) {
  if (!plain) throw new ChatError('Only words can be sent later.');
  if (!isOpen(chat) || asksMe(chat)) throw new ChatError('Say hello first. You can send things later once you two talk.', 403);
  if (sendAt.getTime() < Date.now() || sendAt.getTime() > Date.now() + 365 * DAY) throw new ChatError('Pick a time in the next year.');
  if ((await prisma.scheduledMessage.count({ where: { channelId: chat.id, authorId: me.id } })) >= 100) throw new ChatError('100 messages are waiting here already.');
  const { id } = await prisma.scheduledMessage.create({ data: { channelId: chat.id, authorId: me.id, content: text, silent, sendAt } });
  return { scheduled: { id, text, sendAt: sendAt.toISOString() } };
}

/** Sends what is due in these chats. There is no timer: whoever looks first sets it off. Taking the row away and writing the message are one step, so it goes out exactly once. */
export async function deliverDue(chatIds: string[]): Promise<void> {
  const due = await prisma.scheduledMessage.findMany({ where: { channelId: { in: chatIds }, sendAt: { lte: new Date() } }, orderBy: { sendAt: 'asc' }, take: 20 });
  for (const one of due) await deliver(one);
}
/** Null when somebody else was quicker, or when its writer may not write there any more: then the words go to their own notes, and they are told. */
export async function deliver(one: { id: string; channelId: string; authorId: string; content: string; silent: boolean; sendAt: Date }): Promise<ChatMessage | null> {
  const writer = { id: one.authorId, guest: false };
  const [chat] = await chatsOf(writer, [one.channelId]);
  const may = chat && !closed(writer, chat);
  const mentions = may ? await mentionsIn(chat, one.content) : [];
  const id = await prisma.$transaction(async (tx) => {
    const { count } = await tx.scheduledMessage.deleteMany({ where: { id: one.id } });
    if (!count) return null;
    if (!may) {
      await appendMessage(tx, await chatUnder(tx, savedKey(writer.id), [writer.id]), { authorId: writer.id, kind: 'TEXT', content: one.content });
      await tx.notification.create({ data: { userId: writer.id, scopeType: 'social', scopeId: 'social', type: 'not_sent', title: 'A message you planned didn’t go out', body: 'You can’t write there any more. It’s in My notes.' } });
      return null;
    }
    // It says the time it was meant for, unless something was said since.
    const last = await tx.message.findFirst({ where: { channelId: chat.id }, orderBy: { messageSequence: 'desc' }, select: { createdAt: true } });
    const createdAt = new Date(Math.min(Date.now(), Math.max(one.sendAt.getTime(), last?.createdAt.getTime() ?? 0)));
    return (await post(tx, writer, chat, { kind: 'TEXT', content: one.content, silent: one.silent, mentions, clientRequestId: one.id, createdAt }, [], { read: false })).id;
  });
  if (!id) return null;
  const message = (await showMessages(writer, chat, [id]))[0];
  await tellAbout(chat, message);
  return message;
}
