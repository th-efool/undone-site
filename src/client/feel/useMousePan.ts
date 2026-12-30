import { useEffect, type RefObject } from 'react';
import { coast, pace } from '@undone/notes-board/feel';
import { swallowClick } from './still';

/** A row that scrolls sideways can also be pulled with the mouse, and slides on when it is let go. Fingers already do that. `skip` names what is pulled itself. */
export function useMousePan(row: RefObject<HTMLElement | null>, key: unknown = '', skip?: string) {
  useEffect(() => {
    const box = row.current;
    if (!box) return;
    let stop = () => {};
    const down = (event: PointerEvent) => {
      stop();
      if (event.pointerType !== 'mouse' || event.button || box.scrollWidth <= box.clientWidth + 2 || (skip && (event.target as Element).closest(skip))) return;
      const from = event.clientX;
      const at = box.scrollLeft;
      const speed = pace();
      let on = false;
      const move = (next: PointerEvent) => {
        const by = next.clientX - from;
        if (!on && Math.abs(by) < 5) return;
        if (!on) { on = true; box.style.scrollSnapType = 'none'; box.style.cursor = 'grabbing'; }
        speed.add(next.clientX, 0, next.timeStamp);
        box.scrollLeft = at - by;
      };
      const up = (next: PointerEvent) => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        if (!on) return;
        swallowClick();
        box.style.cursor = '';
        let left = box.scrollLeft;
        stop = coast(speed.now(next.timeStamp), (dx) => { left -= dx; box.scrollLeft = left; }, () => { box.style.scrollSnapType = ''; });
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    };
    const still = (event: Event) => event.preventDefault();
    box.addEventListener('pointerdown', down);
    box.addEventListener('dragstart', still);
    box.addEventListener('wheel', () => stop(), { passive: true });
    return () => { stop(); box.removeEventListener('pointerdown', down); box.removeEventListener('dragstart', still); };
  }, [row, key, skip]);
}
