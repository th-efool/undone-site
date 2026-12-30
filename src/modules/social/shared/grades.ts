import type { Wear } from './look';
import { SECONDS_PER_PIECE, addDays, daysBetween, type Day } from './rules';

export type Grade = 1 | 2 | 3 | 4 | 5 | 6 | 7;
/** From how much XP. Once reached it stays: these may be lowered one day, never raised, and nothing ever takes XP away. */
export const GRADES = [
  { from: 0, name: 'New face' }, { from: 50, name: 'Familiar face' }, { from: 250, name: 'Regular' }, { from: 800, name: 'Good company' },
  { from: 2000, name: 'Old hand' }, { from: 4500, name: 'Cornerstone' }, { from: 9500, name: 'Evergreen' },
] as const;
const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const;
export const ALL_GRADES: readonly Grade[] = [1, 2, 3, 4, 5, 6, 7];
export const numeral = (grade: Grade) => NUMERALS[grade - 1];
export const gradeName = (grade: Grade) => GRADES[grade - 1].name;

/** What things are worth. Whatever friends give each other counts once a day, so nothing can be farmed. Streaks and gems give none. */
export const XP = { done: 10, early: 10, pieces: 6, beside: 5, brought: 3, gave: 2, got: 2, pledge: 25, bracelet: 25 } as const;
export type XpReason = 'beside' | 'brought' | 'gave' | 'got' | 'pledge' | 'bracelet';
/** The first done days of a week count double, so three days a week is a good week. */
export const EARLY_DAYS = 3;
/** What a day is worth so far. It never falls while the day grows, so what to add is the difference before and after. */
export const xpOfDay = ({ pieces, seconds, done }: Pick<Day, 'pieces' | 'seconds' | 'done'>, early: boolean) =>
  Math.min(XP.pieces, Math.max(pieces, Math.floor(seconds / SECONDS_PER_PIECE))) + (done ? XP.done + (early ? XP.early : 0) : 0);
/** The Monday of that week. 2024-01-01 was one. */
export const mondayOf = (day: string) => addDays(day, -(((daysBetween('2024-01-01', day) % 7) + 7) % 7));

export const gradeOf = (xp: number) => GRADES.filter(({ from }) => xp >= from).length as Grade;
/** What is still missing, and how far along. Null at the last one. */
export function nextGrade(xp: number): { grade: Grade; left: number; share: number } | null {
  const now = gradeOf(xp);
  if (now === 7) return null;
  const [{ from }, { from: to }] = [GRADES[now - 1], GRADES[now]];
  return { grade: (now + 1) as Grade, left: to - xp, share: (xp - from) / (to - from) };
}
const PER_BERRY = 2500;
export const BERRIES = 12;
/** After the last grade, a gold berry on the wreath now and then. */
export const berriesOf = (xp: number) => Math.min(BERRIES, Math.max(0, Math.floor((xp - GRADES[6].from) / PER_BERRY)));
/** What others see of it: never the number. */
export interface Rank { grade: Grade; berries: number }
export const rankOf = (xp: number): Rank => ({ grade: gradeOf(xp), berries: berriesOf(xp) });

/** What a creature can wear, and what it takes: a grade, or something done with a friend. */
export const EARNED: Readonly<Record<Wear, { grade: Grade } | { by: 'bracelet' | 'evenings' | 'promise'; how: string }>> = {
  glasses: { grade: 2 }, bobble: { grade: 2 }, cap: { grade: 3 }, phones: { grade: 4 }, scarf: { grade: 5 }, straw: { grade: 6 }, wreath: { grade: 7 },
  ribbon: { by: 'bracelet', how: 'Comes with your first finished bracelet' },
  daisy: { by: 'evenings', how: 'Comes after ten evenings in a study room with a friend' },
  crown: { by: 'promise', how: 'Comes with the first promise you keep with a friend' },
};
export type Feats = Record<'bracelet' | 'evenings' | 'promise', boolean>;
export const wearsOf = (grade: Grade, feats: Feats) => (Object.keys(EARNED) as Wear[]).filter((wear) => { const need = EARNED[wear]; return 'grade' in need ? grade >= need.grade : feats[need.by]; });
export const howToGet = (wear: Wear) => { const need = EARNED[wear]; return 'grade' in need ? `Comes with grade ${numeral(need.grade)}` : need.how; };
export const wearsAt = (grade: Grade) => (Object.keys(EARNED) as Wear[]).filter((wear) => { const need = EARNED[wear]; return 'grade' in need && need.grade === grade; });
