/**
 * The rules of body doubling: when a day counts, what keeps a streak, how one is won back, what earns gems.
 * Pure functions over plain values; `server/days.ts` stores what they return.
 */
export const SECONDS_PER_PIECE = 300;
export const GOALS = [1, 3, 6] as const;
export const MAX_RESTORES = 2;
export const EXTRA_PER_RESTORE = 5;
/** A streak can wait for somebody this many missed days. */
export const MAX_MISSED = 3;
export const RESTORE_PRICE = 40;

export const GEMS = { goal: 5, extra: 1, extraPerDay: 10, session: 2, nudge: 5, pledge: 30 } as const;
export const MILESTONES: Readonly<Record<number, number>> = { 3: 10, 7: 25, 14: 40, 30: 80, 50: 120, 100: 200, 200: 200, 365: 200 };
/** A day worth telling friends about: this many times the goal, and never fewer than six pieces. */
const BIG_DAY = 3;

export interface Keep {
  streak: number;
  longestStreak: number;
  lastDoneDay: string | null;
  lostStreak: number;
  lostDays: number;
  lostOn: string | null;
  restores: number;
  extra: number;
}
export interface Day {
  pieces: number;
  seconds: number;
  goal: number;
  done: boolean;
}
export interface Step {
  keep: Keep;
  day: Day;
  /** This step made the day count. */
  justDone: boolean;
  /** Missed days that now count as kept. */
  restoredDays: string[];
  /** The streak that was won back with this step. */
  wonBack: number;
  earnedRestore: boolean;
  milestone: number | null;
  bigDay: boolean;
  gems: { reason: 'goal' | 'extra' | 'streak'; ref: string; amount: number }[];
}

const DAY_MS = 86_400_000;
const toMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: string, count: number) => new Date(toMs(day) + count * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((toMs(to) - toMs(from)) / DAY_MS);

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
/** The calendar day it is for somebody. */
export const dayIn = (timeZone: string, now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
export const hourIn = (timeZone: string, now = new Date()) =>
  Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(now));
/** Minutes past midnight on their own clock. */
export const minuteIn = (timeZone: string, now = new Date()) => {
  const [hour, minute] = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now).split(':');
  return Number(hour) * 60 + Number(minute);
};

export const isDone = ({ pieces, seconds, goal }: Omit<Day, 'done'>) => pieces >= goal || seconds >= goal * SECONDS_PER_PIECE;
export const piecesLeft = (day: Day) => (day.done ? 0 : Math.max(1, day.goal - day.pieces));
/** Minutes of learning until the day counts, at most: it takes either enough pieces or enough time, and the nearer one says how long. */
export const minutesLeft = (day: Day) => (day.done ? 0 : Math.max(1, Math.ceil(Math.min(piecesLeft(day) * SECONDS_PER_PIECE, day.goal * SECONDS_PER_PIECE - day.seconds) / 60)));

const daysAfter = (day: string, count: number) => Array.from({ length: count }, (_, index) => addDays(day, index + 1));

/** What happened while they were away. Runs before anything else on a new day; harmless when repeated. */
export function settle(keep: Keep, today: string): { keep: Keep; restoredDays: string[] } {
  let next = keep;
  if (next.lostOn && next.lostOn < today) next = { ...next, lostStreak: 0, lostDays: 0, lostOn: null };
  if (!next.lastDoneDay || next.streak === 0) return { keep: next, restoredDays: [] };

  const missed = daysBetween(next.lastDoneDay, today) - 1;
  if (missed <= 0) return { keep: next, restoredDays: [] };
  if (missed <= next.restores) {
    return {
      keep: { ...next, restores: next.restores - missed, lastDoneDay: addDays(today, -1) },
      restoredDays: daysAfter(next.lastDoneDay, missed),
    };
  }
  const canReturn = missed <= MAX_MISSED && next.streak >= 2;
  return {
    keep: { ...next, streak: 0, ...(canReturn && { lostStreak: next.streak, lostDays: missed, lostOn: today }) },
    restoredDays: [],
  };
}

/** Puts a lost streak back, in front of whatever today already added. */
export function winBack(keep: Keep, today: string): { keep: Keep; restoredDays: string[] } {
  const streak = keep.lostStreak + keep.streak;
  return {
    keep: {
      ...keep,
      streak,
      longestStreak: Math.max(keep.longestStreak, streak),
      lastDoneDay: keep.streak > 0 ? today : addDays(today, -1),
      lostStreak: 0,
      lostDays: 0,
      lostOn: null,
    },
    restoredDays: daysAfter(addDays(today, -keep.lostDays - 1), keep.lostDays),
  };
}

/** Gems it takes to bring the streak back right now; saved restores pay first. */
export const winBackPrice = ({ lostDays, restores }: Pick<Keep, 'lostDays' | 'restores'>) => Math.max(0, lostDays - restores) * RESTORE_PRICE;

/**
 * Somebody finished pieces, or spent time in a study room. `there`: they got something done next to a friend for long enough,
 * which makes the day count without any pieces.
 */
export function learn(before: Keep, was: Day, today: string, add: { pieces: number; seconds: number; there?: boolean }): Step {
  const settled = settle(before, today);
  let keep = settled.keep;
  const restoredDays = [...settled.restoredDays];
  const day: Day = { ...was, pieces: was.pieces + add.pieces, seconds: was.seconds + add.seconds };
  day.done = was.done || !!add.there || isDone(day);

  const gems: Step['gems'] = [];
  const justDone = day.done && !was.done;
  // An evening can be counted the morning after. If a later day counts already, the streak has moved on without it.
  const longer = justDone && !(keep.lastDoneDay && keep.lastDoneDay >= today);
  if (longer) {
    const streak = keep.streak + 1;
    keep = { ...keep, streak, longestStreak: Math.max(keep.longestStreak, streak), lastDoneDay: today };
  }
  if (justDone) {
    gems.push({ reason: 'goal', ref: today, amount: GEMS.goal });
  }

  // Twice the goal on the day they come back.
  let wonBack = 0;
  if (keep.lostOn === today && day.pieces >= day.goal * 2) {
    wonBack = keep.lostStreak;
    const back = winBack(keep, today);
    keep = back.keep;
    restoredDays.push(...back.restoredDays);
  }

  const past = (pieces: number) => Math.max(0, pieces - day.goal);
  const extra = past(day.pieces) - past(was.pieces);
  let earnedRestore = false;
  if (extra > 0) {
    let total = keep.extra + extra;
    let { restores } = keep;
    while (total >= EXTRA_PER_RESTORE && restores < MAX_RESTORES) {
      total -= EXTRA_PER_RESTORE;
      restores += 1;
      earnedRestore = true;
    }
    keep = { ...keep, restores, extra: Math.min(total, EXTRA_PER_RESTORE) };
    for (let piece = past(was.pieces) + 1; piece <= Math.min(past(day.pieces), GEMS.extraPerDay); piece += 1) {
      gems.push({ reason: 'extra', ref: `${today}:${piece}`, amount: GEMS.extra });
    }
  }

  const milestone = longer && MILESTONES[keep.streak] ? keep.streak : null;
  if (milestone) gems.push({ reason: 'streak', ref: `${milestone}:${today}`, amount: MILESTONES[milestone] });

  const big = Math.max(6, day.goal * BIG_DAY);
  return { keep, day, justDone, restoredDays, wonBack, earnedRestore, milestone, bigDay: day.pieces >= big && was.pieces < big, gems };
}

/** What a streak is worth right now, seen by somebody else, without writing anything. */
export function streakNow(keep: Pick<Keep, 'streak' | 'lastDoneDay' | 'restores'>, today: string): number {
  if (!keep.lastDoneDay) return 0;
  return daysBetween(keep.lastDoneDay, today) - 1 <= keep.restores ? keep.streak : 0;
}
