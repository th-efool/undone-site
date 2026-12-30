import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import type { MyCard } from '@/src/modules/social/shared/people';
import { readLook } from '@/src/modules/social/shared/look';
import { addDays, piecesLeft } from '@/src/modules/social/shared/rules';
import { openDay } from './days';
import { personSelect, toFull } from './people';

const WEEK = 7;

/** What my own account card shows: me, and how today is going. Light, because it opens from every page. */
export async function loadMyCard(userId: string, timeZone?: string): Promise<MyCard> {
  const [{ profile, today, day }, user] = await Promise.all([
    prisma.$transaction((tx) => openDay(tx, userId, timeZone)),
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: personSelect }),
  ]);
  const [days, runs] = await Promise.all([
    prisma.activityDay.findMany({ where: { userId, day: { gt: addDays(today, -WEEK), lte: today } }, select: { day: true, done: true, restored: true } }),
    prisma.cohort.findFirst({ where: { OR: [{ creatorId: userId }, { members: { some: { userId, role: { in: ['CREATOR', 'MODERATOR'] } } } }] }, select: { id: true } }),
  ]);
  return {
    person: toFull(user),
    look: readLook(profile.look, userId),
    streak: profile.streak,
    today: { pieces: day.pieces, minutes: Math.floor(day.seconds / 60), left: piecesLeft(day), done: day.done },
    week: Array.from({ length: WEEK }, (_, index) => {
      const date = addDays(today, index - WEEK + 1);
      const row = days.find((one) => one.day === date);
      return { day: date, state: row?.done ? 'done' : row?.restored ? 'kept' : 'off' };
    }),
    runs: !!runs,
  };
}
