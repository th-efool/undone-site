import { useCallback, useEffect, useRef } from 'react';

/** Far enough down, or a quick flick (px per ms), closes it. */
const FAR = 0.28;
const FLICK = 0.5;
/** Before this many px it may still be a tap. */
const SLOP = 6;

/**
 * A sheet that follows the finger: pulled down from anywhere while its content is at the top, it closes; let go too early, it springs back.
 * Gives back a ref for the sheet. `--pull` is how far down it is, `--gone` the same from 0 to 1, for the shade behind it.
 */
export function usePullDown(onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });

  return useCallback((sheet: HTMLElement | null) => {
    if (!sheet) return;
    let start: { x: number; y: number } | null = null;
    let last = { y: 0, at: 0, speed: 0 };
    let pulling = false;
    const shade = sheet.previousElementSibling as HTMLElement | null;
    const pull = (distance: number) => {
      sheet.style.setProperty('--pull', `${distance}px`);
      shade?.style.setProperty('--gone', `${Math.min(1, distance / sheet.offsetHeight)}`);
    };
    const begin = (event: TouchEvent) => {
      const { clientX: x, clientY: y } = event.touches[0];
      start = event.touches.length === 1 ? { x, y } : null;
      last = { y, at: event.timeStamp, speed: 0 };
    };
    const move = (event: TouchEvent) => {
      if (!start) return;
      const { clientX: x, clientY: y } = event.touches[0];
      const down = y - start.y;
      if (!pulling) {
        if (Math.hypot(x - start.x, down) < SLOP) return;
        // Up, sideways, or further down in a long sheet: that is scrolling.
        if (down <= Math.abs(x - start.x) || sheet.scrollTop > 0) { start = null; return; }
        pulling = true;
        start.y = y;
        sheet.dataset.pulling = '';
      }
      if (event.cancelable) event.preventDefault();
      if (event.timeStamp > last.at) last = { y, at: event.timeStamp, speed: (y - last.y) / (event.timeStamp - last.at) };
      pull(Math.max(0, y - start.y));
    };
    const end = (event: TouchEvent) => {
      const distance = pulling && start ? last.y - start.y : 0;
      const quick = event.timeStamp - last.at < 80 && last.speed > FLICK;
      const was = pulling;
      start = null;
      pulling = false;
      delete sheet.dataset.pulling;
      if (!was) return;
      if (event.type === 'touchend' && distance > 0 && (quick || distance > sheet.offsetHeight * FAR)) close.current();
      else pull(0);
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
  }, []);
}
