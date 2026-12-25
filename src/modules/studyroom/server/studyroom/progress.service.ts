import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { addDays, dayIn } from '@/src/modules/social/shared/rules';
import type { StudyProgress } from '@/src/modules/studyroom/shared/studyroom/openRooms';

const WEEK = 7;

/** What the timer has added up to, and the same streak the rest of the site shows. */
export async function studyProgress(userId: string, timeZone?: string): Promise<StudyProgress> {
  const now = new Date();
  const profile = await prisma.socialProfile.findUnique({ where: { userId }, select: { timezone: true, streak: true, longestStreak: true, lastDoneDay: true } });
  const zone = timeZone ?? profile?.timezone ?? 'UTC';
  const today = dayIn(zone, now);
  const days = Array.from({ length: WEEK }, (_, index) => addDays(today, index - WEEK + 1));
  const [total, recent, counted] = await Promise.all([
    prisma.studySession.aggregate({ where: { userId }, _sum: { elapsedSeconds: true } }),
    // One day more than a week, because a day here can begin before the same day in UTC.
    prisma.studySession.findMany({ where: { userId, createdAt: { gt: new Date(now.getTime() - (WEEK + 1) * 86_400_000) } }, select: { startedAt: true, elapsedSeconds: true, status: true } }),
    prisma.activityDay.findMany({ where: { userId, day: { in: days } }, select: { day: true, done: true, restored: true } }),
  ]);
  const seconds = new Map<string, number>();
  let todayRounds = 0;
  for (const { startedAt, elapsedSeconds, status } of recent) {
    const day = dayIn(zone, startedAt);
    seconds.set(day, (seconds.get(day) ?? 0) + elapsedSeconds);
    if (day === today && status === 'COMPLETED') todayRounds += 1;
  }
  const minutes = (day: string) => Math.floor((seconds.get(day) ?? 0) / 60);
  // A streak that was not kept yesterday is over, even when nobody has opened the page since.
  const alive = profile?.lastDoneDay && profile.lastDoneDay >= addDays(today, -1);
  return {
    totalMinutes: Math.floor((total._sum.elapsedSeconds ?? 0) / 60), todayMinutes: minutes(today), todayRounds,
    streak: alive ? profile.streak : 0, longestStreak: profile?.longestStreak ?? 0,
    week: days.map((day) => ({ day, minutes: minutes(day), done: counted.some((one) => one.day === day && (one.done || one.restored)) })),
  };
}
