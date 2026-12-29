import { readLine, readTask } from '../NotesTiles/when';
import {
  DEFAULT_PRIORITY,
  HUE_LIST,
  formatDue,
  formatLength,
  newId,
  toIsoDay,
  type BoardLabel,
  type Hue,
} from './board';

export interface ParsedCardInput {
  title: string;
  labelIds: string[];
  newLabels: BoardLabel[];
  dueDate?: string;
  plannedAt?: string;
  minutes?: number;
  priority: 'medium' | 'high' | 'urgent';
}

/** Has no width. Inside a word it stops the word from being read as a day, a length or a label. */
const PLAIN = '\u2060';
const TAG = /(^|\s)#([a-zA-Z0-9_-]+)/g;
const BANG = /(^|\s)(!{1,2})(?=\s|$)/g;
const LIST_PREFIX = /^\s*(?:[-*•]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/;

function pickHueForName(name: string, index: number): Hue {
  let hash = index;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return HUE_LIST[hash % HUE_LIST.length] ?? 'blue';
}

/**
 * Parses quick-entry syntax such as `Lab report #lab friday 90m !` into structured card fields.
 * Never returns an empty title if `rawLine` had non-whitespace characters.
 */
export function parseQuickCard(
  rawLine: string,
  existingLabels: readonly BoardLabel[] = [],
  now = new Date(),
): ParsedCardInput | null {
  const stripped = rawLine.replace(LIST_PREFIX, '').trim();
  if (!stripped) return null;

  const labelIds: string[] = [];
  const newLabels: BoardLabel[] = [];
  let priority: 'medium' | 'high' | 'urgent' = DEFAULT_PRIORITY;

  // 1. Extract #tag tokens
  let working = stripped.replace(TAG, (_full, lead: string, rawTag: string) => {
    const low = rawTag.toLowerCase();
    const match =
      existingLabels.find((l) => l.id.toLowerCase() === low || l.name.toLowerCase() === low) ??
      existingLabels.find((l) => l.name.toLowerCase().startsWith(low)) ??
      newLabels.find((l) => l.id.toLowerCase() === low || l.name.toLowerCase() === low);

    if (match) {
      if (!labelIds.includes(match.id)) labelIds.push(match.id);
    } else {
      const cleanName = rawTag.replace(/[-_]+/g, ' ');
      const display = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
      const created: BoardLabel = {
        id: newId('lbl'),
        name: display,
        hue: pickHueForName(low, existingLabels.length + newLabels.length),
      };
      newLabels.push(created);
      labelIds.push(created.id);
    }
    return lead;
  });

  // 2. Extract standalone ! or !! priority markers
  working = working.replace(BANG, (_full, lead: string, bangs: string) => {
    priority = bangs.length >= 2 ? 'urgent' : 'high';
    return lead;
  });

  // 3. Extract natural date, time, and duration via NotesTiles `readTask`
  const taskParsed = readTask(working, now);
  const dueDate = taskParsed.date ? toIsoDay(taskParsed.date) : undefined;
  const plannedAt = taskParsed.date && taskParsed.time ? `${toIsoDay(taskParsed.date)}T${taskParsed.time}` : undefined;
  const minutes = taskParsed.minutes ?? undefined;

  const finalTitle = (taskParsed.title.trim() || working.replace(/\s+/g, ' ').trim() || stripped).replaceAll(PLAIN, '');

  return {
    title: finalTitle,
    labelIds,
    newLabels,
    ...(dueDate ? { dueDate } : {}),
    ...(plannedAt ? { plannedAt } : {}),
    ...(minutes ? { minutes } : {}),
    priority,
  };
}

/** Parses one or many lines (e.g. pasted list) and deduplicates newly created labels across lines. */
export function parseQuickCardLines(
  rawText: string,
  existingLabels: readonly BoardLabel[] = [],
  now = new Date(),
): { cards: Omit<ParsedCardInput, 'newLabels'>[]; newLabels: BoardLabel[] } {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const knownLabels: BoardLabel[] = [...existingLabels];
  const createdLabels: BoardLabel[] = [];
  const cards: Omit<ParsedCardInput, 'newLabels'>[] = [];

  for (const line of lines) {
    const parsed = parseQuickCard(line, knownLabels, now);
    if (!parsed) continue;
    for (const nl of parsed.newLabels) {
      knownLabels.push(nl);
      createdLabels.push(nl);
    }
    const { newLabels: _omit, ...cardFields } = parsed;
    cards.push(cardFields);
  }

  return { cards, newLabels: createdLabels };
}

export interface DraftToken {
  text: string;
  /** The words it was read from, and where they stand in the draft. */
  words?: string;
  at?: [number, number];
}

const clockText = (time: string) => {
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  return `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, '0')}` : ''}${hour < 12 ? 'am' : 'pm'}`;
};

/** What the add field understood, shown live below it. */
export function draftTokens(draft: string, labels: readonly BoardLabel[] = [], now = new Date()): DraftToken[] {
  const count = draft.split(/\r?\n/).filter((line) => line.trim()).length;
  if (!count) return [];
  const tokens: DraftToken[] = count > 1 ? [{ text: `${count} cards` }] : [];
  const end = draft.trimEnd().length;
  const start = draft.lastIndexOf('\n', end - 1) + 1;
  const line = draft.slice(start, end);

  const found: DraftToken[] = [];
  const add = (text: string, from: number, to: number) => {
    const words = line.slice(from, to);
    const lead = words.length - words.trimStart().length;
    found.push({ text, words: words.trim(), at: [start + from + lead, start + from + words.trimEnd().length] });
  };
  // Blanks of the same length keep every other word where it was.
  const rest = line
    .replace(TAG, (all, _lead: string, _tag: string, at: number) => {
      const parsed = parseQuickCard(all, labels, now);
      const label = [...labels, ...(parsed?.newLabels ?? [])].find(({ id }) => id === parsed?.labelIds[0]);
      add(`#${label?.name ?? all.trim().slice(1)}`, at, at + all.length);
      return ' '.repeat(all.length);
    })
    .replace(BANG, (all, _lead: string, bangs: string, at: number) => {
      add(bangs.length > 1 ? 'Urgent' : 'High', at, at + all.length);
      return ' '.repeat(all.length);
    });
  for (const [from, to] of readLine(rest, now).marks) {
    const { date, time, minutes } = readTask(line.slice(from, to), now);
    const text = minutes ? formatLength(minutes) : ((time && clockText(time)) || (date && formatDue(toIsoDay(date), now)?.label));
    if (text) add(text, from, to);
  }
  return [...tokens, ...found.sort((a, b) => a.at![0] - b.at![0])];
}

/** The draft with these words kept as words. */
export const keepPlain = (draft: string, [from, to]: [number, number]) =>
  draft.slice(0, from) + draft.slice(from, to).replace(/\S+/g, (word) => word[0] + PLAIN + word.slice(1)) + draft.slice(to);
