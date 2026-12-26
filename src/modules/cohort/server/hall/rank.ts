import { addDays, dayIn } from '@/src/modules/social/shared/rules';

/** Seconds somebody learned within one hour of the world's clock, `YYYY-MM-DDTHH`. */
export type Hour = { userId: string; hour: string; seconds: number };
/** Saves on somebody's notes, or thanks for their answers, in one month. */
export type Got = { userId: string; month: string; count: number };
export type Ranked = { id: string; count: number }[];

/** Leaving a video running all night makes nobody a champion. */
const DAY_MOST = 4 * 3600;
const HERO_LEAST = 30 * 60;
/** More than are ever shown, because some of them may be blocked, private or gone. */
const KEPT = 20;

/** Each person's seconds per day of their own calendar. */
export function perDay(hours: Hour[], zoneOf: (userId: string) => string): Map<string, Map<string, number>> {
  const people = new Map<string, Map<string, number>>();
  for (const { userId, hour, seconds } of hours) {
    const day = dayIn(zoneOf(userId), new Date(`${hour}:00:00Z`));
    const days = people.get(userId) ?? new Map<string, number>();
    days.set(day, Math.min(DAY_MOST, (days.get(day) ?? 0) + seconds));
    people.set(userId, days);
  }
  return people;
}

/** Minutes between two days. `from` and `to` are days, both included. A month is `2026-12` to `2026-12-31`. */
export function learned(days: Map<string, number> | undefined, from = '', to = '9'): number {
  return Math.floor([...(days ?? [])].reduce((sum, [day, seconds]) => (day >= from && day <= to ? sum + seconds : sum), 0) / 60);
}
export const monthEnd = (month: string) => `${month}-31`;

/** Best first; whoever has nothing is not in it. Equal ones stand by id, so the order holds still. */
export const rank = (counts: Iterable<[id: string, count: number]>): Ranked =>
  [...counts].filter(([, count]) => count > 0).sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1)).slice(0, KEPT).map(([id, count]) => ({ id, count }));

export function sum(got: Got[], month?: string): Map<string, number> {
  const people = new Map<string, number>();
  for (const one of got) if (!month || one.month === month) people.set(one.userId, (people.get(one.userId) ?? 0) + one.count);
  return people;
}

/** Who learned the most more in these seven days than in their own seven before. Somebody new has no week to compare with. */
export function heroes(people: Map<string, Map<string, number>>, today: string): Ranked {
  return rank([...people].map(([id, days]) => {
    const now = learned(days, addDays(today, -6), today);
    const before = learned(days, addDays(today, -13), addDays(today, -7));
    return [id, before > 0 && (now - before) * 60 >= HERO_LEAST ? now - before : 0];
  }));
}

/** Three at most, and never the last of those who took part. Fewer than three make no contest. */
export const podium = <T>(all: T[]): T[] => (all.length < 3 ? [] : all.slice(0, Math.min(3, all.length - 1)));
