import { useCallback, useEffect, useRef } from 'react';
import { pace, play, SETTLE, SPRING, still } from '@undone/notes-board/feel';
import { rubber } from './still';

const PHONE = '(max-width: 768px)';
/** Whether something between the finger and the sheet wants the pull for itself: it is scrolled down, or it is a slider, a crop, a drawing. */
function taken(from: Element, sheet: Element) {
  for (let one: Element | null = from; one && one !== sheet; one = one.parentElement) {
    const { touchAction, overflowY } = getComputedStyle(one);
    if (touchAction === 'none' || one.matches('input[type=range], [role=slider]')) return true;
    if (one.scrollTop > 0 && /auto|scroll/.test(overflowY)) return true;
  }
  return sheet.scrollTop > 0;
}

/**
 * On phones, what came up from the bottom can be pulled back down: slowly past a third, or with a flick.
 * `stay`: something is typed in it, so it gives a little and comes back. `shade: false`: there is none before it. Returns a ref for it.
 */
export function usePullAway(onClose: () => void, { stay = false, shade: shaded = true }: { stay?: boolean; shade?: boolean } = {}) {
  const now = useRef({ onClose, stay });
  useEffect(() => { now.current = { onClose, stay }; });
  return useCallback((sheet: HTMLElement | null) => {
    if (!sheet) return;
    const shade = shaded ? (sheet.previousElementSibling as HTMLElement | null) : null;
    let start: { x: number; y: number } | null = null;
    let [on, by] = [false, 0];
    let speed = pace();
    const put = (down: number) => {
      sheet.style.transform = down ? `translateY(${down}px)` : '';
      if (shade) shade.style.opacity = down > 0 ? `${1 - Math.min(0.9, down / sheet.offsetHeight)}` : '';
    };
    const begin = (event: TouchEvent) => {
      const { clientX: x, clientY: y } = event.touches[0];
      start = event.touches.length === 1 && matchMedia(PHONE).matches ? { x, y } : null;
      speed = pace();
    };
    const move = (event: TouchEvent) => {
      if (!start) return;
      const { clientX: x, clientY: y } = event.touches[0];
      const down = y - start.y;
      if (!on) {
        if (Math.hypot(x - start.x, down) < 7) return;
        if (down <= Math.abs(x - start.x) || taken(event.target as Element, sheet)) { start = null; return; }
        on = true;
        start.y = y;
        sheet.style.animation = 'none';
      }
      if (event.cancelable) event.preventDefault();
      speed.add(0, y, event.timeStamp);
      by = Math.max(0, y - start.y);
      if (now.current.stay) by = rubber(by, 40);
      put(by);
    };
    const end = (event: TouchEvent) => {
      start = null;
      if (!on) return;
      on = false;
      const quick = speed.now(event.timeStamp)[1] > 0.5;
      const was = by;
      by = 0;
      if (event.type === 'touchend' && !now.current.stay && was > 0 && (quick || was > sheet.offsetHeight * 0.3)) {
        const { onClose: close } = now.current;
        if (still() || !sheet.animate) return close();
        if (shade) shade.style.opacity = '0';
        const flight = sheet.animate([{ transform: `translateY(${was}px)` }, { transform: `translateY(${sheet.offsetHeight + 20}px)` }], { duration: 170, easing: SETTLE, fill: 'forwards' });
        // One that is only hidden has to stand in its place when it opens again.
        flight.onfinish = () => { close(); setTimeout(() => { flight.cancel(); put(0); }, 80); };
        return;
      }
      put(0);
      play(sheet, [{ transform: `translateY(${was}px)` }, { transform: 'translateY(0)' }], 300, SPRING);
    };
    sheet.addEventListener('touchstart', begin, { passive: true });
    sheet.addEventListener('touchmove', move, { passive: false });
    sheet.addEventListener('touchend', end);
    sheet.addEventListener('touchcancel', end);
    return () => {
      sheet.removeEventListener('touchstart', begin);
      sheet.removeEventListener('touchmove', move);
      sheet.removeEventListener('touchend', end);
      sheet.removeEventListener('touchcancel', end);
    };
  }, [shaded]);
}
