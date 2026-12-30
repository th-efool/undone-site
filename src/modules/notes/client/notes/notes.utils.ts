import type { NoteDocument, NotebookEntity } from './models/notes.models';

/** Display tones for the five notebook colors the app offers. Any other stored color is shown as is. */
export const NOTEBOOK_TONES: Record<string, string> = {
  '#4f46e5': '#6b9cff',
  '#f59e0b': '#dba63c',
  '#10b981': '#97c195',
  '#ef4444': '#df8068',
  '#8b5cf6': '#ab98e6',
};

export const notebookTone = (color: string | undefined) => NOTEBOOK_TONES[color ?? ''] ?? (color || '#6b9cff');

export function timeAgo(iso: string): string {
  const then = new Date(iso);
  const minutes = Math.floor((Date.now() - then.getTime()) / 60000);
  if (Number.isNaN(minutes)) return '';
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  if (minutes < 10080) return `${Math.floor(minutes / 1440)}d ago`;
  return then.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export const countLabel = (count: number, noun: string) => `${count} ${count === 1 ? noun : `${noun}s`}`;

/**
 * Ensures a note, board, or notebook name is unique among its active siblings by auto-incrementing
 * (`Untitled Note` -> `Untitled Note 2` -> `Untitled Note 3`, etc.).
 */
export function uniqueTitleInNotebook(wantedTitle: string, existingTitles: Iterable<string>): string {
  const clean = wantedTitle.trim() || 'Untitled Note';
  const taken = new Set<string>();
  for (const title of existingTitles) {
    const t = title.trim().toLowerCase();
    if (t) taken.add(t);
  }
  if (!taken.has(clean.toLowerCase())) return clean;
  const root = clean.replace(/\s+\d+$/, '').trim() || clean;
  let n = 2;
  while (taken.has(`${root} ${n}`.toLowerCase())) n += 1;
  return `${root} ${n}`;
}

export function matchesQuery(item: NoteDocument | NotebookEntity, query: string): boolean {
  const q = query.trim().toLowerCase();
  const tags = 'tags' in item ? item.tags.join(' ') : '';
  return `${item.title} ${tags}`.toLowerCase().includes(q);
}

export interface DueCard {
  key: string;
  noteId: string;
  title: string;
  board: string;
  date: Date;
  done: boolean;
}

/** Board cards that are due in the current week, earliest first. */
export function cardsDueThisWeek(notes: NoteDocument[]): DueCard[] {
  const start = new Date();
  start.setDate(start.getDate() - start.getDay());
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(start.getDate() + 7);

  return notes
    .flatMap((note) => {
      const doneColumns = new Set(
        (note.kanbanColumns ?? [])
          .filter((col) => col.finishes || col.label.toLowerCase().includes('done'))
          .map((col) => col.id),
      );
      return (note.kanbanCards ?? [])
        .filter((card) => !card.archivedAt)
        .map((card) => ({
          key: `${note.id}-${card.id}`,
          noteId: note.id,
          title: card.label || card.title || 'Untitled card',
          board: note.title,
          date: new Date(card.dueDate || card.deadline || NaN),
          done: doneColumns.has(card.column) || Boolean(card.column?.toLowerCase().includes('done')),
        }));
    })
    .filter((card) => card.date >= start && card.date < end)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}
