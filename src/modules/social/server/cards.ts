import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { changeCard, directKey, postCard } from '@/src/server/infrastructure/db/postgres/repositories/chatCards.repo';
import { SOCIAL_PATH } from '@/src/modules/messaging/shared/chat';
import type { SocialCard } from '@/src/modules/social/shared/cards';
import type { Tx } from './people';

/** Something left for a friend opens by itself after this long. */
export const OPENS_MS = 86_400_000;
/** Where a note about something in a chat leads. */
export const chatLink = (channelId: string) => `${SOCIAL_PATH}?chat=${channelId}`;

/** Puts a card into the chat of two friends and returns the way there. `line` is what lists and searches show of it. */
export async function postBetween(tx: Tx, fromId: string, toId: string, line: string, card: SocialCard): Promise<string> {
  return chatLink((await postCard(tx, { fromId, toId, line, card })).channelId);
}

type Kind = SocialCard['card'];
type Change = { [K in Kind]: { card: K; id: string } & Partial<Extract<SocialCard, { card: K }>> }[Kind];
/** Changes a card two friends have in their chat, and returns the way there. What was sent before there were cards has none. */
export async function changeBetween(oneId: string, otherId: string, change: Change): Promise<string> {
  return prisma.$transaction(async (tx) => {
    // Held while it changes, so that two answers at once do not undo each other.
    const [found] = await tx.$queryRaw<{ id: string; channelId: string; data: SocialCard }[]>`
      SELECT m.id, m."channelId", m.data FROM conversations v JOIN channels c ON c."conversationId" = v.id JOIN messages m ON m."channelId" = c.id
      WHERE v."directKey" = ${directKey(oneId, otherId)} AND m.kind = 'CARD' AND m.data->>'id' = ${change.id} AND m.data->>'card' = ${change.card} LIMIT 1 FOR UPDATE OF m`;
    if (!found) return SOCIAL_PATH;
    const next = { ...found.data, ...change };
    if (Object.entries(change).some(([key, value]) => JSON.stringify(found.data[key as keyof SocialCard]) !== JSON.stringify(value))) await changeCard(tx, found.id, next);
    return chatLink(found.channelId);
  });
}

/** What friends left for somebody can be opened now: they are in the photo, or it was left before `before`. */
export async function readyPresents(userId: string, before?: Date) {
  const waiting = await prisma.parcel.findMany({ where: { toId: userId, kind: 'LEFT', openedAt: null, ...(before && { createdAt: { lt: before } }) }, select: { id: true, fromId: true } });
  for (const { id, fromId } of waiting) await changeBetween(fromId, userId, { card: 'present', id, ready: true });
}

export const pledgeTitle = (pledge: { kind: string; minutes: number | null; days: number }, cohort: string | null) =>
  pledge.kind === 'COHORT' ? `Finish ${cohort ?? 'a cohort'}` : `${pledge.minutes} minutes a day, ${pledge.days > 7 ? 'for a month' : 'this week'}`;

/** A promise as both see it now. */
export async function promiseCard(tx: Tx, pledgeId: string): Promise<Extract<SocialCard, { card: 'promise' }>> {
  const pledge = await tx.pledge.findUniqueOrThrow({ where: { id: pledgeId }, include: { members: { orderBy: { userId: 'asc' } }, cohort: { select: { title: true } } } });
  const kept = pledge.status === 'KEPT';
  const given = kept ? await tx.parcel.findMany({ where: { kind: 'OUTFIT', key: pledgeId }, select: { fromId: true } }) : [];
  return {
    card: 'promise', id: pledgeId, title: pledgeTitle(pledge, pledge.cohort?.title ?? null), status: pledge.status as 'PROPOSED' | 'ACTIVE' | 'KEPT' | 'ENDED', days: pledge.days, endsAt: pledge.endsAt?.toISOString() ?? null,
    sides: pledge.members.map(({ userId, done, target }) => ({ userId, done, target })),
    treats: kept ? pledge.members.map(({ userId }) => userId).filter((id) => !given.some(({ fromId }) => fromId === id)) : [],
  };
}
export async function refreshPromise(pledgeId: string): Promise<string> {
  const card = await promiseCard(prisma, pledgeId);
  return changeBetween(card.sides[0].userId, card.sides[1].userId, card);
}
