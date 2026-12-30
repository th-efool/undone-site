import 'server-only';
import { randomBytes } from 'node:crypto';
import { after } from 'next/server';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { sendPush } from '@/src/server/infrastructure/push/webPush';
import type { Person } from '@/src/modules/social/shared/contracts';
import { XP, gradeOf, type Grade, type XpReason } from '@/src/modules/social/shared/grades';
import { isTimeZone } from '@/src/modules/social/shared/rules';

export type Tx = Prisma.TransactionClient;

export class SocialError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'SocialError';
  }
}

export const personSelect = { id: true, name: true, username: true, image: true } as const;
export type Row = { id: string; name: string | null; username: string | null; image: string | null };

export const firstName = (row: Pick<Row, 'name' | 'username'>) => row.name?.trim().split(/\s+/)[0] || row.username || 'Somebody';
export const toPerson = (row: Row): Person => ({ id: row.id, name: firstName(row), username: row.username, image: row.image });

/** With the whole name, for lists and profiles. */
export const toFull = (row: Row) => ({ ...toPerson(row), fullName: row.name?.trim() || row.username || 'Somebody' });

/** The last sign of life anywhere on Undone, written once a minute at most. */
export const wasHere = (userId: string, now = new Date()) =>
  prisma.socialProfile.updateMany({ where: { userId, OR: [{ hereAt: null }, { hereAt: { lt: new Date(now.getTime() - 60_000) } }] }, data: { hereAt: now } });

/** For LIKE, where `_` and `%` mean "anything". Prisma's case-insensitive `equals` is a LIKE too: without this, ma_a finds maya. */
export const likeText = (value: string) => value.replace(/[\\%_]/g, '\\$&');
/** Whoever has this username or this id: not everybody ever picked a username. Nobody can claim an id as theirs (`api/people/names.ts`). */
export const called = (handle: string) => {
  const clean = handle.trim().replace(/^@+/, '');
  return { OR: [{ username: { equals: likeText(clean), mode: 'insensitive' as const } }, { id: clean }] };
};

export const newFriendCode = () => randomBytes(9).toString('base64url');

/** Creates the profile on first use and holds its row until the transaction ends, so two finished pieces cannot count over each other. */
export function lockProfile(tx: Tx, userId: string, timeZone?: string) {
  const timezone = isTimeZone(timeZone) ? timeZone : undefined;
  return tx.socialProfile.upsert({
    where: { userId },
    create: { userId, timezone: timezone ?? 'UTC', friendCode: newFriendCode() },
    update: { ...(timezone && { timezone }), updatedAt: new Date() },
  });
}

/** Books gems once per (reason, ref) and returns how many were new. */
export async function addGems(tx: Tx, userId: string, entries: { reason: string; ref: string; amount: number }[]): Promise<number> {
  if (!entries.length) return 0;
  const booked = await tx.gemEntry.createManyAndReturn({
    data: entries.map((entry) => ({ ...entry, userId })), skipDuplicates: true, select: { amount: true },
  });
  const total = booked.reduce((sum, { amount }) => sum + amount, 0);
  if (total) await tx.socialProfile.update({ where: { userId }, data: { gems: { increment: total } } });
  return total;
}

/**
 * Adds XP to somebody whose profile the caller holds (`lockProfile`), one person at a time. A new grade becomes a moment, which their page and
 * their friends' feed tell of; the answer is that grade, or null.
 */
export async function addXp(tx: Tx, userId: string, amount: number): Promise<Grade | null> {
  if (amount <= 0) return null;
  const { xp } = await tx.socialProfile.update({ where: { userId }, data: { xp: { increment: amount } }, select: { xp: true } });
  const grade = gradeOf(xp);
  if (grade === gradeOf(xp - amount)) return null;
  await addMoments(tx, userId, [{ kind: 'GRADE', key: `GRADE:${grade}`, data: { grade } }]);
  return grade;
}
/** XP for something with a friend, once per reason and `ref`: with a day as `ref` that is once a day. It lies next to the gems, worth none. */
export async function bookXp(tx: Tx, userId: string, reason: XpReason, ref: string): Promise<Grade | null> {
  const { count } = await tx.gemEntry.createMany({ data: [{ userId, reason: `xp-${reason}`, ref, amount: 0 }], skipDuplicates: true });
  return count ? addXp(tx, userId, XP[reason]) : null;
}

/** Runs once the answer is on its way, so that no action waits for it or fails because of it. */
export function later(what: string, work: () => Promise<unknown>) {
  const run = () => work().then(() => undefined, (error) => console.error(`[social] ${what} failed`, error));
  try {
    after(run);
  } catch {
    // Outside a request (the evening cron, scripts) there is no answer to wait for.
    void run();
  }
}

export type Moment = { kind: string; key: string; data?: Prisma.InputJsonObject };
/** Keeps each moment once and returns the keys that were new. */
export const addMoments = async (tx: Tx, userId: string, moments: Moment[]): Promise<string[]> =>
  moments.length
    ? (await tx.socialEvent.createManyAndReturn({ data: moments.map(({ kind, key, data = {} }) => ({ userId, kind, key, data })), skipDuplicates: true, select: { key: true } })).map(({ key }) => key)
    : [];

/** What a note asked for was answered or taken back, so it has nothing left to say. */
export const settled = (userId: string, actorId: string, type: 'follow_request' | 'pledge' | 'left' | 'claim' | 'nudge' | 'partner_ask') =>
  prisma.notification.updateMany({ where: { userId, actorId, type, isRead: false }, data: { isRead: true, readAt: new Date() } });

/** A note on their page, and a push when they allowed it. Never fails the action that caused it. */
export async function tell(userId: string, note: { type: string; actorId?: string; title: string; body: string; ref?: string }) {
  try {
    const muted = await prisma.notificationPreference.findUnique({ where: { userId }, select: { mutedScopes: true, pushNotifications: true } });
    if (Array.isArray(muted?.mutedScopes) && muted.mutedScopes.includes('social')) return;
    await prisma.notification.create({
      data: {
        userId, actorId: note.actorId ?? null, scopeType: 'social', scopeId: 'social', entityId: note.ref ?? null,
        type: note.type, title: note.title, body: note.body.slice(0, 200),
      },
    });
    if (muted?.pushNotifications !== false) await sendPush(userId);
  } catch (error) {
    console.error('[social] note failed', error);
  }
}

export const pair = (a: string, b: string) => (a < b ? { lowId: a, highId: b } : { lowId: b, highId: a });

export async function blockedWith(userId: string): Promise<Set<string>> {
  const blocks = await prisma.userBlock.findMany({
    where: { OR: [{ blockerId: userId }, { blockedId: userId }] }, select: { blockerId: true, blockedId: true },
  });
  return new Set(blocks.map(({ blockerId, blockedId }) => (blockerId === userId ? blockedId : blockerId)));
}

/** The friend, or a refusal. Every action on another person starts here. */
export async function friendOf(userId: string, friendId: string) {
  const row = await prisma.friendship.findUnique({
    where: { lowId_highId: pair(userId, friendId) }, include: { low: { select: personSelect }, high: { select: personSelect } },
  });
  if (!row?.acceptedAt || (await blockedWith(userId)).has(friendId)) throw new SocialError('You two are not friends yet.', 403);
  return row.lowId === friendId ? row.low : row.high;
}
