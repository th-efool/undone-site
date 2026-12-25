import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { lockProfile } from './people';

/** No sign of life for this long, and somebody is no longer in their feed. The player speaks up every four minutes at most. */
const HERE_MS = 6 * 60_000;

export const isHere = (row: { learningSince: Date | null; seenAt: Date | null }, now: Date) =>
  !!row.learningSince && !!row.seenAt && now.getTime() - row.seenAt.getTime() < HERE_MS;

/** The player says somebody is in their feed. */
export async function sit(userId: string, timeZone?: string) {
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    const before = await lockProfile(tx, userId, timeZone);
    await tx.socialProfile.update({ where: { userId }, data: { learningSince: isHere(before, now) ? before.learningSince : now, seenAt: now, hereAt: now } });
  });
}

/** They closed the player. */
export async function standUp(userId: string) {
  await prisma.socialProfile.updateMany({ where: { userId }, data: { learningSince: null, seenAt: null, hereAt: new Date() } });
}
