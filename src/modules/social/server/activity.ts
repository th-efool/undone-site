import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { connectToMongoDB } from '@/src/server/infrastructure/db/mongodb/client';
import { UserChunkProgress } from '@/src/server/database/mongo/models/UserChunkProgress';
import type { DayStep } from '@/src/modules/social/shared/contracts';
import { GEMS, dayIn, learn, piecesLeft, settle, type Day, type Keep } from '@/src/modules/social/shared/rules';
import { addGems, addMoments, firstName, lockProfile, personSelect, piecesIn, tell, wornBy, type Moment, type Tx } from './people';

const keepOf = ({ streak, longestStreak, lastDoneDay, lostStreak, lostDays, lostOn, restores, extra }: Keep): Keep =>
  ({ streak, longestStreak, lastDoneDay, lostStreak, lostDays, lostOn, restores, extra });

export async function markRestored(tx: Tx, userId: string, days: string[], goal: number) {
  for (const day of days) {
    await tx.activityDay.upsert({ where: { userId_day: { userId, day } }, create: { userId, day, goal, restored: true }, update: { restored: true } });
  }
}

/** The day as it is when somebody opens the page: missed days are settled first. */
export async function openDay(tx: Tx, userId: string, timeZone?: string) {
  const profile = await lockProfile(tx, userId, timeZone);
  const today = dayIn(profile.timezone);
  const { keep, restoredDays } = settle(keepOf(profile), today);
  await markRestored(tx, userId, restoredDays, profile.goal);
  const changed = JSON.stringify(keep) !== JSON.stringify(keepOf(profile));
  if (changed) await tx.socialProfile.update({ where: { userId }, data: keep });
  const row = await tx.activityDay.findUnique({ where: { userId_day: { userId, day: today } } });
  const day: Day = row ?? { pieces: 0, seconds: 0, goal: profile.goal, done: false };
  return { profile: { ...profile, ...keep }, today, day };
}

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
  const finished = cohortId ? await isFinished(userId, cohortId) : false;

  const result = await prisma.$transaction(async (tx) => {
    const { profile, today, day: was } = await openDay(tx, userId, timeZone);
    if (sessionId && !(await addGems(tx, userId, [{ reason: 'session', ref: sessionId, amount: GEMS.session }]))) return null;

    const step = learn(keepOf(profile), was, today, { pieces, seconds });
    await tx.socialProfile.update({ where: { userId }, data: step.keep });
    const { done, goal } = step.day;
    // They walk into the photo as they look now, and stay in it that way.
    const picked = step.justDone && await tx.parcel.findFirst({ where: { toId: userId, kind: 'OUTFIT', day: today }, orderBy: { createdAt: 'desc' }, select: { item: true } });
    const into = step.justDone && { doneAt: new Date(), look: { ...wornBy(userId, profile.look, picked ? picked.item : null) } };
    await tx.activityDay.upsert({
      where: { userId_day: { userId, day: today } },
      create: { userId, day: today, pieces: step.day.pieces, seconds: step.day.seconds, goal, done, ...into },
      update: { pieces: step.day.pieces, seconds: step.day.seconds, done, ...into },
    });
    await markRestored(tx, userId, step.restoredDays, goal);
    await addGems(tx, userId, step.gems);

    const moments: Moment[] = [];
    if (step.milestone) moments.push({ kind: 'STREAK', key: `STREAK:${step.milestone}:${today}`, data: { days: step.milestone } });
    if (step.wonBack) moments.push({ kind: 'WON_BACK', key: `WON_BACK:${today}`, data: { days: step.wonBack } });
    if (step.bigDay) moments.push({ kind: 'BIG_DAY', key: `BIG_DAY:${today}`, data: { minutes: Math.round(step.day.seconds / 60) } });
    if (finished) moments.push({ kind: 'FINISHED', key: `FINISHED:${cohortId}`, data: { cohortId: cohortId! } });
    await addMoments(tx, userId, moments);

    const nudges = step.justDone
      ? await tx.nudge.updateManyAndReturn({ where: { toId: userId, day: today, kind: 'NUDGE', answeredAt: null }, data: { answeredAt: new Date() }, select: { id: true, fromId: true } })
      : [];
    await addGems(tx, userId, nudges.map(({ id }) => ({ reason: 'nudge', ref: id, amount: GEMS.nudge })));
    const kept = await countPledges(tx, { userId, today, seconds: step.day.seconds, pieces, cohortId });
    return { step, nudges, kept };
  });
  if (!result) return null;

  const { step, nudges, kept } = result;
  const thanks = await thank(userId, nudges, kept);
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

/** Moves this person's open pledges on, and returns the ones both have now kept. */
async function countPledges(tx: Tx, now: { userId: string; today: string; seconds: number; pieces: number; cohortId?: string }) {
  const open = await tx.pledgeMember.findMany({
    where: { userId: now.userId, completedAt: null, pledge: { status: 'ACTIVE', endsAt: { gt: new Date() } } }, include: { pledge: true },
  });
  const kept: string[] = [];
  for (const { pledge, ...mine } of open) {
    const more = pledge.kind === 'COHORT'
      ? (pledge.cohortId === now.cohortId ? now.pieces : 0)
      : mine.lastDay !== now.today && now.seconds >= (pledge.minutes ?? 0) * 60 ? 1 : 0;
    if (!more) continue;
    const done = Math.min(mine.target, mine.done + more);
    await tx.pledgeMember.update({
      where: { pledgeId_userId: { pledgeId: pledge.id, userId: now.userId } },
      data: { done, lastDay: now.today, ...(done === mine.target && { completedAt: new Date() }) },
    });
    if (done < mine.target) continue;
    // Only one of two simultaneous finishers turns the pledge into a kept one.
    const { count } = await tx.pledge.updateMany({
      where: { id: pledge.id, status: 'ACTIVE', members: { none: { completedAt: null } } }, data: { status: 'KEPT' },
    });
    if (count) kept.push(pledge.id);
  }
  return kept;
}

/** Rewards for other people run after the learner's own transaction, one person at a time, so two friends can never block each other. */
async function thank(userId: string, nudges: { id: string; fromId: string }[], kept: string[]): Promise<string | null> {
  if (!nudges.length && !kept.length) return null;
  const me = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: personSelect });
  for (const { id, fromId } of nudges) {
    await prisma.$transaction(async (tx) => { await lockProfile(tx, fromId); await addGems(tx, fromId, [{ reason: 'nudge', ref: id, amount: GEMS.nudge }]); });
    await tell(fromId, { type: 'nudge_worked', actorId: userId, title: `${firstName(me)} just did today’s learning`, body: 'Your nudge did that.' });
  }
  for (const pledgeId of kept) {
    const members = await prisma.pledgeMember.findMany({ where: { pledgeId }, include: { user: { select: personSelect } } });
    for (const { user } of members) {
      const other = members.find((member) => member.userId !== user.id)?.user;
      await prisma.$transaction(async (tx) => {
        await lockProfile(tx, user.id);
        await addGems(tx, user.id, [{ reason: 'pledge', ref: pledgeId, amount: GEMS.pledge }]);
        await addMoments(tx, user.id, [{ kind: 'PLEDGE', key: `PLEDGE:${pledgeId}`, data: { pledgeId, friendId: other?.id ?? null } }]);
      });
      await tell(user.id, { type: 'pledge_kept', actorId: other?.id, title: 'You two did it', body: 'Both of you, all the way to the end.', ref: pledgeId });
    }
  }
  if (!nudges.length) return null;
  const from = await prisma.user.findUnique({ where: { id: nudges[0].fromId }, select: personSelect });
  return from ? firstName(from) : null;
}
