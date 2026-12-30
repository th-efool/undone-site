import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { publishedPieces } from '@/src/modules/cohort/server/progress/pieces';
import { cohortStanding, whatEnded } from '@/src/modules/cohort/server/progress/standing';
import type { DayStep, Ended } from '@/src/modules/social/shared/contracts';
import { GEMS, dayIn, piecesLeft } from '@/src/modules/social/shared/rules';
import { checkBadgesLater } from './badges';
import { countDay, openDay, showUp, thank } from './days';
import { closeBraceletsLater } from './closing';
import { addGems, bookXp, lockProfile, pair } from './people';
import { gradeName, numeral } from '@/src/modules/social/shared/grades';

/** How many pieces a cohort has, as far as learners can see it. */
export const piecesIn = async (cohortId: string) => (await publishedPieces(cohortId)).reduce((sum, { ids }) => sum + ids.length, 0);

/** How many of those somebody finished. */
export const finishedPieces = async (userId: string, cohortId: string) =>
  Object.values((await cohortStanding(userId, cohortId)).lessons).reduce((sum, { done }) => sum + done, 0);

interface Learned {
  userId: string;
  timeZone?: string;
  pieces: number;
  seconds: number;
  cohortId?: string;
  /** The pieces of that cohort they just finished. */
  chunkIds?: string[];
  /** A finished study room session; it counts once. */
  sessionId?: string;
}

/** Counts what somebody just learned: the day, the streak, gems, open pledges, moments, and thanks to whoever nudged them. */
export async function recordLearning({ userId, timeZone, pieces, seconds, cohortId, chunkIds, sessionId }: Learned): Promise<(DayStep & { ended: Ended | null }) | null> {
  const complete = cohortId && chunkIds?.length ? await whatEnded(userId, cohortId, chunkIds) : { finished: false, seasons: [] };

  const counted = await prisma.$transaction(async (tx) => {
    const open = await openDay(tx, userId, timeZone);
    if (sessionId && !(await addGems(tx, userId, [{ reason: 'session', ref: sessionId, amount: GEMS.session }]))) return null;
    return countDay(tx, userId, open, { pieces, seconds, cohortId, ...complete });
  });
  if (!counted) return null;

  const { step } = counted;
  const thanks = await thank(counted);
  const { streak } = step.keep;
  const message = counted.grade ? `That was grade ${numeral(counted.grade)}: ${gradeName(counted.grade)}. See what came with it on Social.` : step.wonBack
    ? `Your ${step.wonBack}-day streak is back.`
    : step.justDone
      ? `Today counts. ${streak > 1 ? `${streak} days in a row.` : 'Day one.'}${thanks ? ` ${thanks}’s nudge worked.` : ''}`
      : step.earnedRestore ? 'You’re ahead. If you miss a day, your streak is safe.' : null;
  return { justDone: step.justDone, streak, left: piecesLeft(step.day), message, ended: counted.ended };
}

/** Somebody has been sitting in a study room for ten minutes or more: that makes their day count, and is an evening next to every friend who sat there too. */
export async function recordPresence(userId: string, from: Date, to: Date): Promise<void> {
  await thank(await prisma.$transaction((tx) => showUp(tx, userId, from.getTime(), to.getTime())));
  const beside = await prisma.roomLease.findMany({
    where: { userId: { not: userId }, createdAt: { lte: from }, expiresAt: { gt: to }, room: { leases: { some: { userId, expiresAt: { gt: to } } } } }, distinct: ['userId'], select: { userId: true }, take: 100,
  });
  if (!beside.length) return;
  const friends = await prisma.friendship.findMany({
    where: { acceptedAt: { not: null }, OR: beside.map((other) => pair(userId, other.userId)) }, select: { lowId: true, highId: true, low: { select: { socialProfile: { select: { timezone: true } } } } },
  });
  if (!friends.length) return;
  await prisma.sideBySide.createMany({ data: friends.map(({ lowId, highId, low }) => ({ lowId, highId, day: dayIn(low.socialProfile?.timezone ?? 'UTC', to) })), skipDuplicates: true });
  // One person at a time, so that two who sit together cannot block each other.
  for (const id of [userId, ...friends.map(({ lowId, highId }) => (lowId === userId ? highId : lowId))]) {
    await prisma.$transaction(async (tx) => { const { timezone } = await lockProfile(tx, id); await bookXp(tx, id, 'beside', dayIn(timezone, to)); });
  }
  closeBraceletsLater(userId);
  checkBadgesLater(...friends.flatMap(({ lowId, highId }) => [lowId, highId]));
}
