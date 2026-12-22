export interface Column {
  id: string;
  label: string;
}

/** A card in the editor's shape. Fields the board does not show are kept as they are. */
export interface Card {
  id: string | number;
  column: string;
  label?: string;
  description?: string;
  cover?: string;
  type?: string;
  priority?: string;
  deadline?: string;
  dueDate?: string;
  updatedAt?: string;
  checklists?: { completed?: boolean }[];
  [key: string]: unknown;
}

export type CardId = Card['id'];

export const DEFAULT_TYPE = 'Task';
export const DEFAULT_PRIORITY = 'medium';

export const PRIORITIES = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
];

/** Saved boards keep their ids, so a counter that restarts on reload would repeat them. */
export const newId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Puts a card in front of `before`, or at the end of `column`. Returns the same array when nothing changes. */
export function moveCard(cards: Card[], id: CardId, column: string, before: CardId | null = null): Card[] {
  const card = cards.find((item) => item.id === id);
  if (!card || before === id) return cards;
  const rest = cards.filter((item) => item.id !== id);
  let index = before === null ? -1 : rest.findIndex((item) => item.id === before);
  if (index < 0) index = rest.map((item) => item.column).lastIndexOf(column) + 1 || rest.length;
  const next = [...rest];
  next.splice(index, 0, card.column === column ? card : { ...card, column, updatedAt: new Date().toISOString() });

  const orderIn = (list: Card[]) =>
    list
      .filter((item) => item.column === column)
      .map((item) => item.id)
      .join('\n');
  return card.column === column && orderIn(next) === orderIn(cards) ? cards : next;
}

/** Puts removed items back where they were, around anything added since. */
export function restore<T>(list: T[], removed: { item: T; index: number }[]): T[] {
  const next = [...list];
  removed.forEach(({ item, index }) => next.splice(Math.min(index, next.length), 0, item));
  return next;
}

/** The day a card is due as `YYYY-MM-DD`, or an empty string. */
export function dueDay(card: Card): string {
  const value = card.dueDate || card.deadline || '';
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '';
}

export function formatDue(day: string, now = new Date()): { label: string; overdue: boolean } | null {
  if (!day) return null;
  const [year, month, date] = day.split('-').map(Number);
  const due = new Date(year, month - 1, date);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((due.getTime() - today.getTime()) / 86_400_000);
  const near: Record<number, string> = { [-1]: 'Yesterday', 0: 'Today', 1: 'Tomorrow' };
  const label =
    near[days] ??
    (days > 1 && days < 7
      ? due.toLocaleDateString('en-US', { weekday: 'long' })
      : due.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: year === today.getFullYear() ? undefined : 'numeric',
        }));
  return { label, overdue: days < 0 };
}
