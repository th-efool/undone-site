import { markOf, type Marks, type Parts } from '@/src/modules/notes/shared/live';

/** A page that was away for longer than this many removals gets the whole note. */
const MOST_GONE = 1_000;

export const readMarks = ({ version, marks }: { version: number; marks?: string }): Marks =>
  marks ? (JSON.parse(marks) as Marks) : { start: version, changed: {}, gone: {} };

/** The marks once `after` has taken the place of `before`. */
export function marksAfter(marks: Marks, before: Parts, after: Parts, version: number): Marks {
  const next: Marks = { start: marks.start, changed: { ...marks.changed }, gone: { ...marks.gone } };
  for (const [key, value] of after) {
    if (before.has(key) && markOf(before.get(key)) === markOf(value)) continue;
    next.changed[key] = version;
    delete next.gone[key];
  }
  for (const key of before.keys()) {
    if (after.has(key)) continue;
    next.gone[key] = version;
    delete next.changed[key];
  }
  const gone = Object.entries(next.gone);
  if (gone.length > MOST_GONE) {
    gone.sort(([, a], [, b]) => b - a);
    next.start = Math.max(next.start, gone[MOST_GONE][1]);
    next.gone = Object.fromEntries(gone.slice(0, MOST_GONE));
  }
  return next;
}
