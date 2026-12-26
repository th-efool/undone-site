import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { directKey } from '@/src/server/infrastructure/db/postgres/repositories/chatCards.repo';
import type { ChatPerson } from '@/src/modules/messaging/shared/chat';
import { maySee, readPrivacy, type Tie } from '@/src/modules/social/shared/people';

export type Tx = Prisma.TransactionClient;
/** Words the page may show as they are. */
export class ChatError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'ChatError';
  }
}

export const personSelect = { id: true, name: true, username: true, image: true } as const;
export type PersonRow = { id: string; name: string | null; username: string | null; image: string | null };
export const toPerson = ({ id, name, username, image }: PersonRow): ChatPerson => {
  const fullName = name?.trim() || username || 'Somebody';
  return { id, name: fullName.split(/\s+/)[0], fullName, username, image };
};
export async function peopleById(ids: Iterable<string>): Promise<Map<string, ChatPerson>> {
  const wanted = [...new Set(ids)];
  if (!wanted.length) return new Map();
  return new Map((await prisma.user.findMany({ where: { id: { in: wanted } }, select: personSelect })).map((row) => [row.id, toPerson(row)]));
}

/** How I stand to somebody, as the database sees it. */
export interface Ties {
  friend: boolean;
  following: boolean;
  followsMe: boolean;
  /** I blocked them. */
  blocked: boolean;
  blockedMe: boolean;
}
/** Columns of `Ties` between me and the person in `them`. */
export const tieColumns = (me: string, them: Prisma.Sql) => Prisma.sql`
  EXISTS (SELECT 1 FROM friendships f WHERE f."acceptedAt" IS NOT NULL AND ((f."lowId" = ${me} AND f."highId" = ${them}) OR (f."lowId" = ${them} AND f."highId" = ${me}))) AS friend,
  EXISTS (SELECT 1 FROM follows f WHERE f."followerId" = ${me} AND f."followeeId" = ${them} AND f."acceptedAt" IS NOT NULL) AS following,
  EXISTS (SELECT 1 FROM follows f WHERE f."followerId" = ${them} AND f."followeeId" = ${me} AND f."acceptedAt" IS NOT NULL) AS "followsMe",
  EXISTS (SELECT 1 FROM user_blocks b WHERE b."blockerId" = ${me} AND b."blockedId" = ${them}) AS blocked,
  EXISTS (SELECT 1 FROM user_blocks b WHERE b."blockerId" = ${them} AND b."blockedId" = ${me}) AS "blockedMe"`;
export async function tiesWith(me: string, ids: string[]): Promise<Map<string, Ties>> {
  if (!ids.length) return new Map();
  const rows = await prisma.$queryRaw<(Ties & { id: string })[]>(Prisma.sql`SELECT t.id, ${tieColumns(me, Prisma.raw('t.id'))} FROM unnest(${ids}::text[]) AS t(id)`);
  return new Map(rows.map((row) => [row.id, row]));
}
const tieOf = (ties: Ties): Tie => (ties.blocked || ties.blockedMe ? 'blocked' : ties.friend ? 'friends' : ties.following ? 'following' : ties.followsMe ? 'follower' : 'none');

/** Here: a sign of life in the last two minutes. The slowest page that is still open asks every 30 seconds. */
export const HERE_MS = 120_000;
export interface Presence { here: boolean; lastHere: string | null }
export const AWAY: Presence = { here: false, lastHere: null };
/** Only what they let me see (`DEFAULT_PRIVACY`). */
export function presence(ties: Ties | undefined, profile: { hereAt: Date | null; privacy: unknown } | null | undefined): Presence {
  if (!ties || !profile?.hereAt || !maySee(tieOf(ties), readPrivacy(profile.privacy).here)) return AWAY;
  return { here: Date.now() - profile.hereAt.getTime() < HERE_MS, lastHere: profile.hereAt.toISOString() };
}

/** Ids of somebody's friends. */
export const friendsSql = (id: string) => Prisma.sql`SELECT CASE WHEN "lowId" = ${id} THEN "highId" ELSE "lowId" END AS id FROM friendships WHERE "acceptedAt" IS NOT NULL AND ("lowId" = ${id} OR "highId" = ${id})`;
/** Friends of mine who are friends of theirs too. Nobody for whoever keeps their lists to themselves. */
export async function mutualWith(me: string, them: string[]): Promise<Map<string, string[]>> {
  if (!them.length) return new Map();
  const rows = await prisma.$queryRaw<{ id: string; people: string[] }[]>(Prisma.sql`
    WITH mine AS (${friendsSql(me)})
    SELECT t.id, array_agg(m.id ORDER BY m.id) AS people FROM unnest(${them}::text[]) AS t(id)
    JOIN friendships f ON f."acceptedAt" IS NOT NULL AND (f."lowId" = t.id OR f."highId" = t.id)
    JOIN mine m ON m.id = CASE WHEN f."lowId" = t.id THEN f."highId" ELSE f."lowId" END
    WHERE NOT EXISTS (SELECT 1 FROM social_profiles s WHERE s."userId" = t.id AND s.privacy->>'people' = 'me')
    GROUP BY t.id`);
  return new Map(rows.map(({ id, people }) => [id, people]));
}

/** Ends following and friendship both ways, as blocking on a profile does. */
export async function block(tx: Tx, me: string, them: string) {
  await tx.userBlock.createMany({ data: { blockerId: me, blockedId: them }, skipDuplicates: true });
  await tx.follow.deleteMany({ where: { OR: [{ followerId: me, followeeId: them }, { followerId: them, followeeId: me }] } });
  const { count } = await tx.friendship.deleteMany({ where: { OR: [{ lowId: me, highId: them }, { lowId: them, highId: me }] } });
  if (count) await tx.conversation.updateMany({ where: { directKey: directKey(me, them), askedId: null }, data: { declinedAt: new Date() } });
}
