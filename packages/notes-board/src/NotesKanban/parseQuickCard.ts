import { readTask } from '../NotesTiles/when';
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
  let working = stripped.replace(/(^|\s)#([a-zA-Z0-9_-]+)/g, (_full, lead: string, rawTag: string) => {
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
  working = working.replace(/(^|\s)(!{1,2})(?=\s|$)/g, (_full, lead: string, bangs: string) => {
    priority = bangs.length >= 2 ? 'urgent' : 'high';
    return lead;
  });

  // 3. Extract natural date, time, and duration via NotesTiles `readTask`
  const taskParsed = readTask(working, now);
  const dueDate = taskParsed.date ? toIsoDay(taskParsed.date) : undefined;
  const plannedAt = taskParsed.date && taskParsed.time ? `${toIsoDay(taskParsed.date)}T${taskParsed.time}` : undefined;
  const minutes = taskParsed.minutes ?? undefined;

  const finalTitle = taskParsed.title.trim() || working.replace(/\s+/g, ' ').trim() || stripped;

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

/** Human-readable token chips shown live underneath the quick-add input. */
export function describeDraftTokens(
  draft: string,
  existingLabels: readonly BoardLabel[] = [],
  now = new Date(),
): string[] {
  const lines = draft
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return [];

  const chips: string[] = [];
  if (lines.length > 1) chips.push(`${lines.length} cards`);

  const activeLine = lines[lines.length - 1]!;
  const parsed = parseQuickCard(activeLine, existingLabels, now);
  if (!parsed) return chips;

  const allLabels = [...existingLabels, ...parsed.newLabels];
  for (const id of parsed.labelIds) {
    const found = allLabels.find((l) => l.id === id);
    if (found) chips.push(`#${found.name}`);
  }
  if (parsed.dueDate) {
    const due = formatDue(parsed.dueDate, now);
    if (due) chips.push(due.label);
  }
  if (parsed.minutes) {
    chips.push(formatLength(parsed.minutes));
  }
  if (parsed.priority === 'high') chips.push('High');
  if (parsed.priority === 'urgent') chips.push('Urgent');

  return chips;
}
