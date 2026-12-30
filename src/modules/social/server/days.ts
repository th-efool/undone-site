import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import type { Ended } from '@/src/modules/social/shared/contracts';
import { GEMS, addDays, dayIn, learn, minuteIn, settle, type Day, type Keep, type Step } from '@/src/modules/social/shared/rules';
import { EARLY_DAYS, mondayOf, xpOfDay, type Grade } from '@/src/modules/social/shared/grades';
import { checkBadgesLater } from './badges';
import { closeBraceletsLater } from './closing';
import { changeBetween, readyPresents, refreshPromise } from './cards';
import { addGems, addMoments, addXp, bookXp, firstName, lockProfile, personSelect, tell, type Moment, type Tx } from './people';

const keepOf = ({ streak, longestStreak, lastDoneDay, lostStreak, lostDays, lostOn, restores, extra }: Keep): Keep =>
  ({ streak, longestStreak, lastDoneDay, lostStreak, lostDays, lostOn, restores, extra });

export async function markRestored(tx: Tx, userId: string, days: string[], goal: number) {
  for (const day of days) {
    await tx.activityDay.upsert({ where: { userId_day: { userId, day } }, create: { userId, day, goal, restored: true }, update: { restored: true } });
  }
}

/** The day as it is when somebody opens the page: missed days are settled first. */
export async function openDay(tx: Tx, userId: string, timeZone?: string, now = new Date()) {
  const profile = await lockProfile(tx, userId, timeZone);
  const today = dayIn(profile.timezone, now);
  const { keep, restoredDays } = settle(keepOf(profile), today);
  await markRestored(tx, userId, restoredDays, profile.goal);
  const changed = JSON.stringify(keep) !== JSON.stringify(keepOf(profile));
  if (changed) await tx.socialProfile.update({ where: { userId }, data: keep });
  const row = await tx.activityDay.findUnique({ where: { userId_day: { userId, day: today } } });
  const day: Day = row ?? { pieces: 0, seconds: 0, goal: profile.goal, done: false };
  return { profile: { ...profile, ...keep }, today, day };
}

interface Did {
  pieces: number;
  seconds: number;
  /** Seconds next to somebody, long enough to count. They are no learning time, but a promise of minutes a day takes them. */
  there?: number;
  cohortId?: string;
  /** That was the last piece of the cohort. */
  finished?: boolean;
  /** Seasons that are complete with it. */
  seasons?: string[];
}
export interface Counted {
  userId: string;
  step: Step;
  /** What brought them. */
  nudges: { id: string; fromId: string }[];
  /** Promises that moved, and those both have now kept. */
  moved: string[];
  kept: string[];
  /** What came to its end just now, for the first time. */
  ended: Ended | null;
  /** The grade they reached with it. */
  grade: Grade | null;
}

/** Adds to an open day: the streak, gems, promises and moments. `thank` follows once the transaction is through. */
export async function countDay(tx: Tx, userId: string, { profile, today, day: was }: Awaited<ReturnType<typeof openDay>>, did: Did, now = new Date()): Promise<Counted> {
  const step = learn(keepOf(profile), was, today, { ...did, there: did.there !== undefined });
  await tx.socialProfile.update({ where: { userId }, data: step.keep });
  const { done, goal } = step.day;
  const into = step.justDone && { doneAt: now, doneMinute: minuteIn(profile.timezone, now) };
  await tx.activityDay.upsert({
    where: { userId_day: { userId, day: today } },
    create: { userId, day: today, pieces: step.day.pieces, seconds: step.day.seconds, goal, done, ...into },
    update: { pieces: step.day.pieces, seconds: step.day.seconds, done, ...into },
  });
  await markRestored(tx, userId, step.restoredDays, goal);
  await addGems(tx, userId, step.gems);
  // The first days of a week count double. Only the step that finishes a day has to know; otherwise the same bonus is in both and cancels out.
  const monday = mondayOf(today);
  const early = step.justDone && await tx.activityDay.count({ where: { userId, done: true, day: { gte: monday, lte: addDays(monday, 6), not: today } } }) < EARLY_DAYS;
  const grade = await addXp(tx, userId, xpOfDay(step.day, early) - xpOfDay(was, early));

  const moments: Moment[] = [];
  if (step.milestone) moments.push({ kind: 'STREAK', key: `STREAK:${step.milestone}:${today}`, data: { days: step.milestone } });
  if (step.wonBack) moments.push({ kind: 'WON_BACK', key: `WON_BACK:${today}`, data: { days: step.wonBack } });
  if (step.bigDay) moments.push({ kind: 'BIG_DAY', key: `BIG_DAY:${today}`, data: { minutes: Math.round(step.day.seconds / 60) } });
  if (did.finished) moments.push({ kind: 'FINISHED', key: `FINISHED:${did.cohortId}`, data: { cohortId: did.cohortId! } });
  const seasonKey = (seasonId: string) => `SEASON:${did.cohortId}:${seasonId}`;
  for (const seasonId of did.seasons ?? []) moments.push({ kind: 'SEASON', key: seasonKey(seasonId), data: { cohortId: did.cohortId!, seasonId } });
  const added = await addMoments(tx, userId, moments);
  const cohort = !!did.finished && added.includes(`FINISHED:${did.cohortId}`);
  const seasonId = did.seasons?.find((id) => added.includes(seasonKey(id)));
  // A cohort that was complete before stays that way, even when a piece was added since.
  const ended = (did.finished && !cohort) || !(cohort || seasonId) ? null : { ...(seasonId && { seasonId }), ...(cohort && { cohort }) };

  const nudges = step.justDone
    ? await tx.nudge.updateManyAndReturn({ where: { toId: userId, day: today, kind: 'NUDGE', answeredAt: null }, data: { answeredAt: now }, select: { id: true, fromId: true } })
    : [];
  await addGems(tx, userId, nudges.map(({ id }) => ({ reason: 'nudge', ref: id, amount: GEMS.nudge })));
  return { userId, step, nudges, ended, grade, ...await countPledges(tx, { userId, today, finished: did.finished, seconds: Math.max(step.day.seconds, did.there ?? 0), pieces: did.pieces, cohortId: did.cohortId }) };
}

/** Sitting in a study room for this long makes the day count. */
const COUNTS_MS = 10 * 60_000;
/**
 * Somebody sat in a study room for long enough, so their day counts like one with the goal reached. It is the day on which those
 * minutes were full, on their own calendar: starting late in the evening still saves that evening.
 */
export async function showUp(tx: Tx, userId: string, from: number, to: number): Promise<Counted> {
  const at = new Date(from + COUNTS_MS);
  return countDay(tx, userId, await openDay(tx, userId, undefined, at), { pieces: 0, seconds: 0, there: Math.round((to - from) / 1000) }, at);
}

/** Moves this person's open pledges on. */
async function countPledges(tx: Tx, now: { userId: string; today: string; seconds: number; pieces: number; cohortId?: string; finished?: boolean }) {
  const open = await tx.pledgeMember.findMany({
    where: { userId: now.userId, completedAt: null, pledge: { status: 'ACTIVE', endsAt: { gt: new Date() } } }, include: { pledge: true },
  });
  const moved: string[] = [];
  const kept: string[] = [];
  for (const { pledge, ...mine } of open) {
    const more = pledge.kind === 'COHORT'
      ? (pledge.cohortId === now.cohortId ? (now.finished ? mine.target : now.pieces) : 0)
      : mine.lastDay !== now.today && now.seconds >= (pledge.minutes ?? 0) * 60 ? 1 : 0;
    if (!more) continue;
    moved.push(pledge.id);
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
  return { moved, kept };
}

/**
 * What a counted day means for other people: thanks for a nudge, a promise both kept, cards in chats. It runs after the learner's own
 * transaction, one person at a time, so two friends can never block each other. Returns whose nudge it was.
 */
export async function thank({ userId, step, nudges, moved, kept }: Counted): Promise<string | null> {
  if (step.justDone) {
    checkBadgesLater(userId, ...nudges.map(({ fromId }) => fromId));
    await readyPresents(userId);
    closeBraceletsLater(userId);
  }
  const ways = new Map<string, string>();
  for (const pledgeId of moved) ways.set(pledgeId, await refreshPromise(pledgeId));
  if (!nudges.length && !kept.length) return null;
  const me = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: personSelect });
  for (const { id, fromId } of nudges) {
    await prisma.$transaction(async (tx) => {
      const { timezone } = await lockProfile(tx, fromId);
      await addGems(tx, fromId, [{ reason: 'nudge', ref: id, amount: GEMS.nudge }]);
      await bookXp(tx, fromId, 'brought', dayIn(timezone));
    });
    const ref = await changeBetween(fromId, userId, { card: 'nudge', id, came: true });
    await tell(fromId, { type: 'nudge_worked', actorId: userId, title: `${firstName(me)} is done for today`, body: 'Your nudge did that.', ref });
  }
  for (const pledgeId of kept) {
    const members = await prisma.pledgeMember.findMany({ where: { pledgeId }, include: { user: { select: personSelect } } });
    for (const { user } of members) {
      const other = members.find((member) => member.userId !== user.id)?.user;
      await prisma.$transaction(async (tx) => {
        await lockProfile(tx, user.id);
        await addGems(tx, user.id, [{ reason: 'pledge', ref: pledgeId, amount: GEMS.pledge }]);
        await bookXp(tx, user.id, 'pledge', pledgeId);
        await addMoments(tx, user.id, [{ kind: 'PLEDGE', key: `PLEDGE:${pledgeId}`, data: { pledgeId, friendId: other?.id ?? null } }]);
      });
      await tell(user.id, { type: 'pledge_kept', actorId: other?.id, title: 'You two did it', body: 'Both of you, all the way to the end.', ref: ways.get(pledgeId) });
      checkBadgesLater(user.id);
    }
  }
  if (!nudges.length) return null;
  const from = await prisma.user.findUnique({ where: { id: nudges[0].fromId }, select: personSelect });
  return from ? firstName(from) : null;
}
