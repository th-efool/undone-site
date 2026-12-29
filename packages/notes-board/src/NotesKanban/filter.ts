import { toIsoDay, type Card } from './board';

export type DueFilter = '' | 'today' | 'late' | 'week' | 'none';
export const DUE_FILTERS: [Exclude<DueFilter, ''>, string][] = [
  ['today', 'Today'],
  ['late', 'Overdue'],
  ['week', 'Due this week'],
  ['none', 'No date'],
];
export const LENGTH_FILTERS: [number, string][] = [
  [30, '30 minutes or less'],
  [60, '1 hour or less'],
];

export interface BoardFilter {
  query: string;
  dueFilter: DueFilter;
  labelFilter: string[];
  /** Only high and urgent cards. */
  important: boolean;
  /** Longest length in minutes, 0 for any. */
  maxLength: number;
}
export const NO_FILTER: BoardFilter = {
  query: '',
  dueFilter: '',
  labelFilter: [],
  important: false,
  maxLength: 0,
};

export interface FilterChip {
  key: string;
  label: string;
  clear: Partial<BoardFilter>;
}
/** Finished cards stand by time, so a card dropped there goes on top, wherever it is held. */
export function landsIn(
  finished: boolean,
  list: Card[],
  drop: { before: string | null; ids: string[] },
) {
  if (!finished) return drop;
  if (list.some((card) => drop.ids.includes(String(card.id)))) return null;
  return { before: list[0] ? String(list[0].id) : null };
}

/** The days "Not now" offers. */
export function laterDays(now = new Date()): [string, string][] {
  const day = (add: number) =>
    toIsoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + add));
  const monday = (8 - now.getDay()) % 7 || 7;
  return [
    ['Tomorrow', day(1)],
    ...(monday > 1 ? [['Monday', day(monday)] as [string, string]] : []),
    ['In 2 weeks', day(14)],
    ['In a month', day(30)],
  ];
}
