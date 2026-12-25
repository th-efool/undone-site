import 'server-only';
import type { Prisma } from '@/generated/prisma/client';

/** Writing into a chat, for everybody who does: the messages page, and the social module when something between friends happens. All of it runs in the caller's transaction. */
type Tx = Prisma.TransactionClient;

/** After this long without a key, somebody is no longer typing. */
export const TYPING_MS = 6000;
export const savedKey = (me: string) => `saved:${me}`;
export const directKey = (a: string, b: string) => [a, b].sort().join(':');

/** The one chat of these people under this key. Two at once wait for each other on the unique key and get the same one. */
export async function chatUnder(tx: Tx, key: string, people: string[]): Promise<string> {
  const find = () => tx.conversation.findUnique({ where: { directKey: key }, select: { id: true, channel: { select: { id: true } } } });
  const found = await find();
  if (found?.channel) {
    await tx.conversationParticipant.updateMany({ where: { conversationId: found.id, leftAt: { not: null } }, data: { leftAt: null } });
    return found.channel.id;
  }
  await tx.conversation.createMany({ data: { kind: 'DIRECT', creatorId: people[0], directKey: key }, skipDuplicates: true });
  const { id } = (await find())!;
  await tx.conversationParticipant.createMany({ data: people.map((userId) => ({ conversationId: id, userId })), skipDuplicates: true });
  await tx.channel.createMany({ data: { name: 'direct', conversationId: id }, skipDuplicates: true });
  return (await find())!.channel!.id;
}

type NewMessage = Omit<Prisma.MessageUncheckedCreateInput, 'channelId' | 'messageSequence'>;
/** Puts a message at the end. Counting up holds the chat's row until the transaction ends, so numbers never repeat and nobody overtakes. */
export async function appendMessage(tx: Tx, channelId: string, message: NewMessage, { read = true } = {}) {
  const { messageCounter: seq, conversationId } = await tx.channel.update({ where: { id: channelId }, data: { messageCounter: { increment: 1 } }, select: { messageCounter: true, conversationId: true } });
  const created = await tx.message.create({ data: { ...message, channelId, messageSequence: seq } });
  // The first words change who is on the list of friends without a chat.
  if (seq === 1 && conversationId) await tx.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });
  if (read) {
    const mine = { lastReadSequence: seq, lastDeliveredSequence: seq, unread: false, typingAt: new Date(Date.now() - TYPING_MS) };
    await tx.channelUserState.upsert({ where: { channelId_userId: { channelId, userId: message.authorId } }, create: { channelId, userId: message.authorId, ...mine }, update: mine });
  }
  await tx.channelUserState.updateMany({ where: { channelId, archivedAt: { not: null }, OR: [{ mutedUntil: null }, { mutedUntil: { lt: new Date() } }] }, data: { archivedAt: null } });
  return created;
}

type CardTarget = { toId: string; channelId?: undefined } | { channelId: string; toId?: undefined };
/** Something between friends, as a message. `line` is what lists, search and quotes show. The caller has checked that they are friends (or that this is their group), and tells them. */
export async function postCard(tx: Tx, { fromId, toId, channelId: group, line, card, silent = false }: CardTarget & { fromId: string; line: string; card: object; silent?: boolean }): Promise<{ messageId: string; channelId: string }> {
  const channelId = toId === undefined ? group : await chatUnder(tx, directKey(fromId, toId), [fromId, toId]);
  if (toId !== undefined) await tx.conversation.updateMany({ where: { directKey: directKey(fromId, toId), askedId: { not: null } }, data: { askedId: null, declinedAt: null } });
  const { id: messageId } = await appendMessage(tx, channelId, { authorId: fromId, kind: 'CARD', content: line, data: card as Prisma.InputJsonObject, silent });
  return { messageId, channelId };
}

/** An answer to a card, or its new score. `Message.updatedAt` carries it to both of them. */
export async function changeCard(tx: Tx, messageId: string, card: object, line?: string): Promise<void> {
  await tx.message.updateMany({ where: { id: messageId, kind: 'CARD', deletedAt: null }, data: { data: card as Prisma.InputJsonObject, revision: { increment: 1 }, ...(line !== undefined && { content: line }) } });
}
