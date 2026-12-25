import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { publishedPieces } from '@/src/modules/cohort/server/progress/pieces';
import { cohortStanding, whatEnded } from '@/src/modules/cohort/server/progress/standing';
import type { DayStep, Ended } from '@/src/modules/social/shared/contracts';
import { GEMS, piecesLeft } from '@/src/modules/social/shared/rules';
import { countDay, openDay, thank } from './days';
import { addGems } from './people';
import { myClock } from './together';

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
  // A clock that rang last night belongs to last night; it goes first.
  await myClock(userId).catch((error) => console.error('[social] clock was not settled', error));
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
  const message = step.wonBack
    ? `Your ${step.wonBack}-day streak is back.`
    : step.justDone
      ? `You’re in today’s photo. ${streak > 1 ? `${streak} days in a row.` : 'Day one.'}${thanks ? ` ${thanks}’s nudge worked.` : ''}`
      : step.earnedRestore ? 'You’re ahead. If you miss a day, your streak is safe.' : null;
  return { justDone: step.justDone, streak, left: piecesLeft(step.day), message, ended: counted.ended };
}
