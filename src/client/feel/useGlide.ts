import { useLayoutEffect, useRef, type RefObject } from 'react';
import { play, SPRING } from '@undone/notes-board/feel';

/** Rows (`data-line`) that change places glide there. `list` says what is shown: another list is no change of places. */
export function useGlide(box: RefObject<HTMLElement | null>, order: string, list: string) {
  const seen = useRef<{ list: string; tops: Map<string, number> } | null>(null);
  useLayoutEffect(() => {
    if (!box.current) { seen.current = null; return; }
    const rows = [...box.current.querySelectorAll<HTMLElement>('[data-line]')];
    const tops = new Map(rows.map((row) => [row.dataset.line!, row.offsetTop]));
    const before = seen.current?.list === list ? seen.current.tops : null;
    seen.current = { list, tops };
    if (!before) return;
    for (const row of rows) {
      const from = before.get(row.dataset.line!);
      const by = from === undefined ? 0 : from - tops.get(row.dataset.line!)!;
      // Further than a screen away nobody could follow it.
      if (from === undefined) play(row, [{ opacity: 0, transform: 'scale(0.94)' }, { opacity: 1, transform: 'none' }], 220);
      else if (by) play(row, [{ transform: `translateY(${Math.max(-600, Math.min(600, by))}px)`, zIndex: by > 0 ? 2 : 1 }, { transform: 'none', zIndex: by > 0 ? 2 : 1 }], 380, SPRING);
    }
  }, [box, order, list]);
}
