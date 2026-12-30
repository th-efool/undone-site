import { NOTE_SURFACES } from '../surfaces';

export type Hue = 'teal' | 'amber' | 'plum' | 'blue' | 'red' | 'grey';

export const HUES: Record<Hue, { dot: string; pale: string; ink: string; label: string }> = {
  teal: { dot: '#17646B', pale: '#B5DEDA', ink: '#0e4a50', label: 'Teal' },
  amber: { dot: '#A65508', pale: '#FBDDA6', ink: '#6b3703', label: 'Amber' },
  plum: { dot: '#8E2A4F', pale: '#EFCBD7', ink: '#4A1636', label: 'Plum' },
  blue: { dot: '#23527A', pale: '#C6DFEF', ink: '#173c5b', label: 'Blue' },
  red: { dot: '#A92A1C', pale: '#F7C3B5', ink: '#7a1b10', label: 'Red' },
  grey: { dot: '#6f6671', pale: '#e4e0e5', ink: '#241326', label: 'Grey' },
};

export const HUE_LIST: Hue[] = ['blue', 'amber', 'teal', 'plum', 'red', 'grey'];

export const BACKGROUNDS = NOTE_SURFACES.map(({ value, label, group }) => ({ value, label, group }));

export const DEFAULT_BACKGROUND = '#d3e2e1';
export const DEFAULT_DAY_LIMIT_MINUTES = 240;

export interface BoardLabel {
  id: string;
  name: string;
  hue: Hue;
  /** Counts down on the label, and revision of its cards comes before it. */
  examDay?: string;
}

export type RepeatKind = 'daily' | 'weekly' | 'monthly' | 'revision';

export interface HistoryItem {
  text: string;
  at: string;
}

export type CustomFieldKind = 'text' | 'number' | 'select' | 'checkbox' | 'date';

export interface CustomFieldDef {
  id: string;
  name: string;
  kind: CustomFieldKind;
  options?: string[];
  showOnCard?: boolean;
}

export interface BoardAutomations {
  tickStepsOnDone?: boolean;
  moveOnTimer?: boolean;
  doingColumnId?: string;
  moveQuietCards?: boolean;
  quietDays?: number;
  quietColumnId?: string;
  spacedRevision?: boolean;
  /** Off until chosen. */
  archiveFinished?: boolean;
  archiveDays?: number;
}

export interface BoardMeta {
  labels?: BoardLabel[];
  background?: string;
  grid?: string;
  cardColorMode?: string;
  automations?: BoardAutomations;
  dayLimitMinutes?: number;
  customFields?: CustomFieldDef[];
  [key: string]: unknown;
}

export interface Column {
  id: string;
  label: string;
  hue?: Hue;
  limit?: number;
  folded?: boolean;
  finishes?: boolean;
  [key: string]: unknown;
}

export interface ChecklistItem {
  id: string;
  text: string;
  completed: boolean;
}

export interface AttachmentItem {
  id: string;
  name: string;
  size: number;
  hash: string;
  mimeType: string;
  dataUrl?: string;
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
  createdAt?: string;
  updatedAt?: string;
  checklists?: ChecklistItem[];
  attachments?: AttachmentItem[];
  assetFileIds?: string[];
  labelIds?: string[];
  minutes?: number;
  spentMinutes?: number;
  plannedAt?: string;
  doneAt?: string;
  /** The column a finished card came from, so reopening puts it back there. */
  cameFrom?: string;
  /** "Not now": the board leaves the card out until this day. */
  hiddenUntil?: string;
  /** The first guess, once `minutes` was corrected to the usual pace. */
  guessMinutes?: number;
  repeat?: RepeatKind;
  revisionStep?: number;
  returnAt?: string;
  archivedAt?: string;
  history?: HistoryItem[];
  noteIds?: string[];
  fields?: Record<string, string | number | boolean>;
  hue?: Hue;
  [key: string]: unknown;
}

export type CardId = Card['id'];

export const DEFAULT_COLUMNS: Column[] = [
  { id: 'todo', label: 'To do', hue: 'blue' },
  { id: 'doing', label: 'Doing', hue: 'amber' },
  { id: 'done', label: 'Done', hue: 'teal', finishes: true },
];

export const DEFAULT_LABELS: BoardLabel[] = [
  { id: 'lab', name: 'Lab', hue: 'plum' },
  { id: 'reading', name: 'Reading', hue: 'blue' },
  { id: 'problem-set', name: 'Problem set', hue: 'teal' },
  { id: 'exam', name: 'Exam', hue: 'red' },
  { id: 'life', name: 'Life', hue: 'amber' },
];

export const DEFAULT_TYPE = 'Task';
export const DEFAULT_PRIORITY = 'medium';

export const PRIORITIES = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
];

export const REVISION_INTERVALS = [1, 3, 7, 21] as const;

export function hueStyle(hue?: Hue): Record<string, string> {
  const entry = HUES[hue && HUES[hue] ? hue : 'grey'];
  return {
    '--hue-dot': entry.dot,
    '--hue-pale': entry.pale,
    '--hue-ink': entry.ink,
    '--col-bg': `color-mix(in srgb, ${entry.pale} 52%, #ffffff)`,
  };
}

/** Visual hue for a column without mutating legacy columns that have no stored `hue`. */
export function columnHue(column: Column, index = 0): Hue {
  if (column.hue && HUES[column.hue]) return column.hue;
  if (column.finishes || /\bdone\b/i.test(column.label)) return 'teal';
  if (/\b(doing|progress|focus)\b/i.test(column.label)) return 'amber';
  if (/\b(review|check)\b/i.test(column.label)) return 'plum';
  if (/\b(idea|backlog|later)\b/i.test(column.label)) return 'grey';
  return HUE_LIST[index % HUE_LIST.length] ?? 'blue';
}

export function isFinishingColumn(column: Column | undefined): boolean {
  if (!column) return false;
  if (typeof column.finishes === 'boolean') return column.finishes;
  return /^done$/i.test(column.label.trim());
}

/** Saved boards keep their ids, so a counter that restarts on reload would repeat them. */
export const newId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function appendHistory(card: Card, text: string, now = new Date().toISOString()): HistoryItem[] {
  const prev = Array.isArray(card.history) ? card.history : [];
  const next = [...prev, { text, at: now }];
  return next.length > 50 ? next.slice(-50) : next;
}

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

/** Moves several cards together into `column` before `before`, keeping their relative order. */
export function moveCards(cards: Card[], ids: readonly CardId[], column: string, before: CardId | null = null): Card[] {
  if (ids.length <= 1) return ids[0] !== undefined ? moveCard(cards, ids[0], column, before) : cards;
  const set = new Set(ids.map(String));
  const picked = cards.filter((c) => set.has(String(c.id)));
  if (!picked.length) return cards;
  const now = new Date().toISOString();
  const moved = picked.map((c) => (c.column === column ? c : { ...c, column, updatedAt: now }));
  const rest = cards.filter((c) => !set.has(String(c.id)));
  let index = before === null || set.has(String(before)) ? -1 : rest.findIndex((c) => String(c.id) === String(before));
  if (index < 0) index = rest.map((item) => item.column).lastIndexOf(column) + 1 || rest.length;
  const next = [...rest];
  next.splice(index, 0, ...moved);
  return next;
}

/** Reorders a column before `targetId` (or to the end when `targetId` is null). */
export function moveColumnTo(columns: Column[], id: string, targetId: string | null): Column[] {
  const from = columns.findIndex((c) => c.id === id);
  if (from < 0 || id === targetId) return columns;
  const next = [...columns];
  const [col] = next.splice(from, 1);
  if (!col) return columns;
  if (targetId === null) {
    next.push(col);
  } else {
    const to = columns.findIndex((c) => c.id === targetId);
    if (to < 0) return columns;
    next.splice(to, 0, col);
  }
  return next.every((c, i) => c.id === columns[i]?.id) ? columns : next;
}

export interface BoardState {
  columns: Column[];
  cards: Card[];
  board: BoardMeta;
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Takes back the fields one step changed. A field that was changed again since keeps its newer value. */
function revertFields<T extends object>(now: T, before: T, after: T): T {
  if (before === after) return now;
  const next = { ...now } as Record<string, unknown>;
  const [was, became] = [before, after] as Record<string, unknown>[];
  let changed = false;
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (same(was![key], became![key]) || !same(next[key], became![key])) continue;
    if (was![key] === undefined) delete next[key];
    else next[key] = was![key];
    changed = true;
  }
  return changed ? (next as T) : now;
}

function revertList<T extends { id: string | number }>(now: T[], before: T[], after: T[]): T[] {
  if (before === after) return now;
  const was = new Map(before.map((item) => [String(item.id), item]));
  const became = new Map(after.map((item) => [String(item.id), item]));
  const next = now
    .filter(({ id }) => was.has(String(id)) || !became.has(String(id)))
    .map((item) => {
      const [old, made] = [was.get(String(item.id)), became.get(String(item.id))];
      return old && made ? revertFields(item, old, made) : item;
    });
  const here = new Set(next.map(({ id }) => String(id)));
  before.forEach((item, index) => {
    if (became.has(String(item.id)) || here.has(String(item.id))) return;
    next.splice(Math.min(index, next.length), 0, item);
    here.add(String(item.id));
  });
  const order = (list: T[], other: Map<string, T>) =>
    list.flatMap(({ id }) => (other.has(String(id)) ? [String(id)] : []));
  if (same(order(before, became), order(after, was))) return next;
  const byId = new Map(next.map((item) => [String(item.id), item]));
  const inOldOrder = before.flatMap(({ id }) => byId.get(String(id)) ?? []);
  let at = 0;
  return next.map((item) => (was.has(String(item.id)) ? inOldOrder[at++]! : item));
}

/** The board as it is now, without the step that led from `before` to `after`. Edits made since are kept. */
export function revertStep(now: BoardState, before: BoardState, after: BoardState): BoardState {
  const columns = revertList(now.columns, before.columns, after.columns);
  const known = new Set(columns.map(({ id }) => id));
  const fallback = columns[0]?.id;
  let cards = revertList(now.cards, before.cards, after.cards);
  if (fallback !== undefined && cards.some((card) => !known.has(card.column))) {
    cards = cards.map((card) => (known.has(card.column) ? card : { ...card, column: fallback }));
  }
  return { columns, cards, board: revertFields(now.board, before.board, after.board) };
}

/** The words of a Markdown text on one line, for the front of a card. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:#{1,6}|>|[-*+•]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/gm, '')
    .replace(/(\*\*|__|~~|==|`+)(?=\S)(.*?\S)\1/g, '$2')
    .replace(/(^|[\s(])([*_])(?=\S)(.*?\S)\2(?=$|[\s).,;:!?])/gm, '$1$3')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The day a card is due as `YYYY-MM-DD`, or an empty string. */
export function dueDay(card: Card): string {
  const value = card.dueDate || card.deadline || '';
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '';
}

export function toIsoDay(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function parseIsoDay(day: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}/.test(day)) return null;
  const [y, m, d] = day.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function formatDue(day: string, now = new Date()): { label: string; overdue: boolean } | null {
  if (!day) return null;
  const due = parseIsoDay(day);
  if (!due) return null;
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
          year: due.getFullYear() === today.getFullYear() ? undefined : 'numeric',
        }));
  return { label, overdue: days < 0 };
}

export function isDueSoon(day: string, now = new Date()): boolean {
  const due = parseIsoDay(day);
  if (!due) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((due.getTime() - today.getTime()) / 86_400_000);
  return days >= 0 && days <= 1;
}

export function formatLength(minutes?: number): string {
  if (!minutes || minutes <= 0) return '';
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** Number of whole days since a card was touched, or 0 if recent / unknown. */
export function quietDaysOf(card: Card, now = Date.now()): number {
  const stamp = card.updatedAt || card.createdAt;
  if (!stamp) return 0;
  const time = Math.max(Date.parse(stamp), card.hiddenUntil ? Date.parse(card.hiddenUntil) : 0);
  if (!Number.isFinite(time)) return 0;
  const days = Math.floor((now - time) / 86_400_000);
  return days >= 14 ? days : 0;
}

const PRIORITY_RANK: Record<string, number> = { urgent: 3, high: 2, medium: 1, low: 0 };
export const priorityRank = (priority?: string) => PRIORITY_RANK[priority ?? DEFAULT_PRIORITY] ?? 1;

export type ColumnSortBy = 'due' | 'priority' | 'length' | 'title';

export function sortCardsInColumn(cards: Card[], columnId: string, by: ColumnSortBy): Card[] {
  const inCol = cards.filter((c) => c.column === columnId && !c.archivedAt);
  if (inCol.length < 2) return cards;
  const sorted = [...inCol].sort((a, b) => {
    if (by === 'due') {
      const da = dueDay(a) || '9999-99-99';
      const db = dueDay(b) || '9999-99-99';
      return da.localeCompare(db);
    }
    if (by === 'priority') return priorityRank(b.priority) - priorityRank(a.priority);
    if (by === 'length') return (a.minutes || 99999) - (b.minutes || 99999);
    return (a.label || '').localeCompare(b.label || '');
  });
  let cursor = 0;
  return cards.map((c) => (c.column === columnId && !c.archivedAt ? sorted[cursor++]! : c));
}

/** "Not now" and its day has not come. */
export const isAway = (card: Card, today: string) => Boolean(card.hiddenUntil && card.hiddenUntil > today);

/** Finished cards, the latest first. Ones without a finishing time keep their order at the end. */
export const byLatestFinished = (cards: Card[]) =>
  [...cards].sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''));

const PACE_CARDS = 5;

/** How long finished cards really took against the first guess (1.5 is half as long again), or null while too few are known. */
export function usualPace(cards: readonly Card[], columns: readonly Column[]): number | null {
  const finishing = new Set(columns.filter(isFinishingColumn).map(({ id }) => id));
  const ratios = byLatestFinished(
    cards.filter((card) => (card.guessMinutes ?? card.minutes) && card.spentMinutes && finishing.has(card.column)),
  )
    .slice(0, 20)
    .map((card) => card.spentMinutes! / (card.guessMinutes ?? card.minutes)!)
    .sort((a, b) => a - b);
  if (ratios.length < PACE_CARDS) return null;
  const middle = ratios.length >> 1;
  return ratios.length % 2 ? ratios[middle]! : (ratios[middle - 1]! + ratios[middle]!) / 2;
}

export interface LookBack {
  finished: Card[];
  /** Time worked on those cards. */
  minutes: number;
  /** Label id ('' for none) and minutes, the longest first. A card counts for its first label. */
  byLabel: [string, number][];
  /** Only the cards that have both a guess and a real time. */
  guessed: number;
  took: number;
}

export function lookBack(cards: readonly Card[], columns: readonly Column[], days: number, now = new Date()): LookBack {
  const finishing = new Set(columns.filter(isFinishingColumn).map(({ id }) => id));
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1).getTime();
  const finished = byLatestFinished(
    cards.filter((card) => card.doneAt && Date.parse(card.doneAt) >= from && (card.archivedAt || finishing.has(card.column))),
  );
  const labels = new Map<string, number>();
  let [minutes, guessed, took] = [0, 0, 0];
  for (const card of finished) {
    const spent = card.spentMinutes ?? 0;
    if (!spent) continue;
    minutes += spent;
    const label = card.labelIds?.[0] ?? '';
    labels.set(label, (labels.get(label) ?? 0) + spent);
    const guess = card.guessMinutes ?? card.minutes;
    if (guess) {
      guessed += guess;
      took += spent;
    }
  }
  return { finished, minutes, byLabel: [...labels].sort((a, b) => b[1] - a[1]), guessed, took };
}

const daysUntil = (day: string, now: Date) => {
  const date = parseIsoDay(day);
  return date ? Math.round((date.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000) : -1;
};

/** How long until the exam, as words, or an empty string without one ahead. */
export function examIn(label: BoardLabel, now = new Date()): string {
  const days = label.examDay ? daysUntil(label.examDay, now) : -1;
  return days < 0 ? '' : days === 0 ? 'today' : days === 1 ? 'tomorrow' : `${days} days`;
}

/** The nearest exam still ahead for a card, over all its labels. */
export const nextExam = (card: Card, labels: readonly BoardLabel[], now = new Date()): string | undefined =>
  labels
    .filter((label) => card.labelIds?.includes(label.id) && examIn(label, now))
    .map((label) => label.examDay!)
    .sort()[0];
