import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import type { ChatRow, MyChatPatch } from '@/src/modules/messaging/shared/chat';
import { closed, enter, pending, type Me } from './access';
import { listed, toRow } from './rows';

/** `forever`, as a date the database can keep. */
const FOREVER = new Date('9999-12-31T00:00:00Z');

/** How I keep a chat. Emptying one and putting it away together is deleting it: it leaves the list until somebody writes again. */
export async function keep(me: Me, chatId: string, patch: MyChatPatch): Promise<{ chat: ChatRow | null }> {
  const chat = await enter(me, chatId);
  const key = { channelId: chatId, userId: me.id };
  // Kept out of `updatedAt`: a key pressed must not make everybody load the chat again.
  if (patch.typing && !closed(me, chat) && !pending(chat)) await prisma.$executeRaw`
    INSERT INTO channel_user_states ("channelId", "userId", "typingAt", "updatedAt") VALUES (${chatId}, ${me.id}, ${new Date()}, ${new Date(0)})
    ON CONFLICT ("channelId", "userId") DO UPDATE SET "typingAt" = EXCLUDED."typingAt"`;
  const { typing: _, readSeq, clear, mutedUntil, pinned, archived, markedUnread, ...same } = patch;
  const seq = clear ? chat.counter : readSeq === undefined ? undefined : Math.min(readSeq, chat.counter);
  const change = {
    ...same,
    ...(pinned !== undefined && { isPinned: pinned }),
    ...(archived !== undefined && { archivedAt: archived ? new Date() : null }),
    ...(mutedUntil !== undefined && { mutedUntil: mutedUntil === 'forever' ? FOREVER : mutedUntil && new Date(mutedUntil) }),
    ...(clear && { clearedToSequence: chat.counter, draft: null }),
    ...(seq !== undefined && { unread: false }),
    ...(markedUnread !== undefined && { unread: markedUnread }),
  };
  if (!Object.keys(change).length) return { chat: null };
  await prisma.channelUserState.upsert({ where: { channelId_userId: key }, create: { ...key, ...change }, update: change });
  // Reading never goes backwards, whichever device says so last.
  if (seq !== undefined) await prisma.channelUserState.updateMany({ where: { ...key, lastReadSequence: { lt: seq } }, data: { lastReadSequence: seq, lastDeliveredSequence: seq } });
  if (seq !== undefined && seq > chat.read) await prisma.notification.updateMany({ where: { userId: me.id, scopeId: chatId, isRead: false }, data: { isRead: true, readAt: new Date() } });
  if (Object.keys(patch).every((part) => part === 'draft' || part === 'typing')) return { chat: null };
  const now = await enter(me, chatId);
  const row = await toRow(me, now);
  return { chat: listed(now, row) || !clear ? row : null };
}
