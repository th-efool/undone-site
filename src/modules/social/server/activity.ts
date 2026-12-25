import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { connectToMongoDB } from '@/src/server/infrastructure/db/mongodb/client';
import { UserChunkProgress } from '@/src/server/database/mongo/models/UserChunkProgress';
import type { DayStep } from '@/src/modules/social/shared/contracts';
import { GEMS, piecesLeft } from '@/src/modules/social/shared/rules';
import { countDay, openDay, thank } from './days';
import { addGems, piecesIn } from './people';
import { myClock } from './together';

export const finishedPieces = async (userId: string, cohortId: string) => {
  await connectToMongoDB();
  return UserChunkProgress.countDocuments({ userId, cohortId, status: 'COMPLETED' });
};

interface Learned {
  userId: string;
  timeZone?: string;
  pieces: number;
  seconds: number;
  cohortId?: string;
  /** A finished study room session; it counts once. */
  sessionId?: string;
}

/** Counts what somebody just learned: the day, the streak, gems, open pledges, moments, and thanks to whoever nudged them. */
export async function recordLearning({ userId, timeZone, pieces, seconds, cohortId, sessionId }: Learned): Promise<DayStep | null> {
  // A clock that rang last night belongs to last night; it goes first.
  await myClock(userId).catch((error) => console.error('[social] clock was not settled', error));
  const finished = cohortId ? await isFinished(userId, cohortId) : false;

  const counted = await prisma.$transaction(async (tx) => {
    const open = await openDay(tx, userId, timeZone);
    if (sessionId && !(await addGems(tx, userId, [{ reason: 'session', ref: sessionId, amount: GEMS.session }]))) return null;
    return countDay(tx, userId, open, { pieces, seconds, cohortId, finished });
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
  return { justDone: step.justDone, streak, left: piecesLeft(step.day), message };
}

async function isFinished(userId: string, cohortId: string) {
  const [total, done] = await Promise.all([piecesIn(cohortId), finishedPieces(userId, cohortId)]);
  return total > 0 && done >= total;
}
