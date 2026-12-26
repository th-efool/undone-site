import 'server-only';
import { after } from 'next/server';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import type { ChatMessage } from '@/src/modules/messaging/shared/chat';
import { notificationService } from '../notifications/notification.service';
import type { CreateNotificationInput } from '../notifications/contracts';
import { asksMe, insiders, pending, type Chat } from './access';
import { HERE_MS } from './people';

/** One line for a note. Hidden words stay hidden. */
export function gist({ kind, text, files, poll }: Pick<ChatMessage, 'kind' | 'text' | 'files' | 'poll'>): string {
  if (kind === 'VOICE') return 'Voice message';
  if (poll) return `Poll: ${poll.question}`;
  const words = text.replace(/\|\|[^]+?\|\|/g, '…').replace(/\*\*|~~|`/g, '').replace(/\s+/g, ' ').trim();
  if (words || !files.length) return words;
  const photos = files.every(({ type }) => type.startsWith('image/'));
  return files.length > 1 ? `${files.length} ${photos ? 'photos' : 'files'}` : photos ? 'A photo' : files[0].name;
}

type Note = Pick<CreateNotificationInput, 'type' | 'title' | 'body' | 'actorId' | 'entityId'>;
/** Leaves a note about a chat after the answer has gone out. The newest replaces an unread one, so ten messages are one note. `scopeId` is the chat: `/social?chat=<id>`. */
export const leaveNote = (chatId: string, userIds: string[], note: Note) => after(async () => {
  try {
    await prisma.notification.deleteMany({ where: { userId: { in: userIds }, scopeId: chatId, type: note.type, isRead: false } });
    await Promise.all(userIds.map((userId) => notificationService.createNotification({ userId, scopeType: 'conversation', scopeId: chatId, ...note })));
  } catch (error) {
    console.error('[chat] note failed', error);
  }
});

/** Tells the other one, or whoever is mentioned or answered in a group. Not when they keep the chat quiet, nor while they are here and following along. */
export async function tellAbout(chat: Chat, message: ChatMessage) {
  if (message.silent || chat.kind === 'SAVED') return;
  const asking = pending(chat) && !asksMe(chat);
  const direct = chat.kind === 'DIRECT';
  const named = new Set(message.mentions.map(({ id }) => id));
  const called = (direct ? [chat.other!] : [...named, ...(message.replyTo ? [message.replyTo.author.id] : [])]).filter((id) => id !== message.author.id);
  if (!called.length) return;
  // Whoever wrote what is answered here may have left since. In a group, somebody blocked says nothing to whoever blocked them.
  const wanted = (await prisma.user.findMany({ where: { AND: [{ id: { in: called }, blockedUsers: { none: { blockedId: message.author.id } } }, insiders(chat)] }, select: { id: true } })).map(({ id }) => id);
  const [states, here] = await Promise.all([
    prisma.channelUserState.findMany({ where: { channelId: chat.id, userId: { in: wanted } }, select: { userId: true, mutedUntil: true, lastReadSequence: true, updatedAt: true } }),
    prisma.socialProfile.findMany({ where: { userId: { in: wanted }, hereAt: { gt: new Date(Date.now() - HERE_MS) } }, select: { userId: true } }),
  ]);
  const now = Date.now();
  const heard = new Set(states.filter((state) =>
    (state.mutedUntil?.getTime() ?? 0) > now
    // The chat is open in front of them: they read what came before this, and moments ago.
    || (state.lastReadSequence >= message.seq - 1 && now - state.updatedAt.getTime() < HERE_MS && here.some(({ userId }) => userId === state.userId))).map(({ userId }) => userId));
  const note = {
    title: asking ? `${message.author.name} wants to talk to you` : direct ? message.author.fullName : chat.title ?? 'Group',
    body: `${message.author.name}: ${gist(message)}`, actorId: message.author.id, entityId: message.id,
  };
  const people = wanted.filter((id) => !heard.has(id));
  const tell = (type: Note['type'], ids: string[]) => { if (ids.length) leaveNote(chat.id, ids, { type, ...note }); };
  if (direct) return tell(asking ? 'message_request' : 'direct_message', people);
  tell('mention', people.filter((id) => named.has(id)));
  tell('reply', people.filter((id) => !named.has(id)));
}
