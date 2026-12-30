import { useEffect, useRef, type RefObject } from 'react';
import { pace, SETTLE, still } from '@undone/notes-board/feel';

function scrollsSideways(from: Element, top: Element) {
  for (let one: Element | null = from; one && one !== top; one = one.parentElement) if (one.scrollWidth > one.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(one).overflowX)) return true;
  return false;
}

/**
 * A page that a finger can push off to the right, like turning back. `--away` (0 to 1) says how far it is, for what lies under it.
 * `skip` names what has its own way of being pulled sideways. A pull to the left that goes far enough calls `onLeft`.
 */
export function useDragAway(box: RefObject<HTMLElement | null>, { on = true, skip, onAway, onLeft, root }: { on?: boolean; skip?: string; onAway: () => void; onLeft?: () => void; root?: RefObject<HTMLElement | null> }) {
  const does = useRef({ onAway, onLeft });
  useEffect(() => { does.current = { onAway, onLeft }; });
  useEffect(() => {
    const element = box.current;
    if (!element || !on) return;
    let start: { x: number; y: number } | null = null;
    let way = 0;
    let by = 0;
    let speed = pace();
    const put = (x: number) => {
      element.style.transform = x ? `translate3d(${x}px, 0, 0)` : '';
      root?.current?.style.setProperty('--away', `${Math.max(0, x) / element.offsetWidth}`);
    };
    const begin = (event: TouchEvent) => {
      const target = event.target as HTMLElement;
      const { clientX: x, clientY: y } = event.touches[0];
      const edge = x < 20 || x > innerWidth - 20;
      const sideways = target.closest('input, textarea, [role=slider], pre, video') || scrollsSideways(target, element);
      start = event.touches.length === 1 && !edge && !sideways && !(skip && target.closest(skip)) ? { x, y } : null;
      way = 0;
      speed = pace();
    };
    const move = (event: TouchEvent) => {
      if (!start) return;
      const { clientX, clientY } = event.touches[0];
      const [x, y] = [clientX - start.x, clientY - start.y];
      if (document.documentElement.hasAttribute('data-carrying')) { start = null; if (way) { way = 0; put(0); } return; }
      if (!way) {
        if (Math.abs(y) > 10 && Math.abs(y) > Math.abs(x)) { start = null; return; }
        if (Math.abs(x) < 14 || Math.abs(x) < Math.abs(y) * 1.6) return;
        way = Math.sign(x);
        if (way < 0 && !does.current.onLeft) { start = null; way = 0; return; }
        root?.current?.setAttribute('data-peek', '');
      }
      // Otherwise the browser turns a page back as well.
      if (event.cancelable) event.preventDefault();
      speed.add(clientX, clientY, event.timeStamp);
      by = way > 0 ? Math.max(0, x) : Math.max(-90, Math.min(0, x * 0.5));
      put(by);
    };
    const end = (event: TouchEvent) => {
      if (!start || !way) { start = null; return; }
      const [vx] = speed.now(event.timeStamp);
      const real = event.type === 'touchend';
      const [was, dir] = [by, way];
      start = null;
      way = 0;
      by = 0;
      const away = real && dir > 0 && (vx > 0.45 || (was > element.offsetWidth * 0.38 && vx > -0.2));
      const done = () => { put(0); root?.current?.removeAttribute('data-peek'); if (away) does.current.onAway(); };
      if (real && dir < 0 && (was < -44 || vx < -0.5)) does.current.onLeft?.();
      if (still() || !element.animate) return done();
      const to = away ? element.offsetWidth : 0;
      root?.current?.style.setProperty('--away', away ? '1' : '0');
      const slide = element.animate([{ transform: `translate3d(${was}px, 0, 0)` }, { transform: `translate3d(${to}px, 0, 0)` }], { duration: away ? Math.max(120, Math.min(260, (to - was) / Math.max(1.2, vx))) : 260, easing: SETTLE, fill: 'forwards' });
      slide.onfinish = () => { done(); slide.cancel(); };
    };
    element.addEventListener('touchstart', begin, { passive: true });
    element.addEventListener('touchmove', move, { passive: false });
    element.addEventListener('touchend', end);
    element.addEventListener('touchcancel', end);
    return () => {
      element.removeEventListener('touchstart', begin);
      element.removeEventListener('touchmove', move);
      element.removeEventListener('touchend', end);
      element.removeEventListener('touchcancel', end);
      element.style.transform = '';
    };
  }, [box, on, skip, root]);
}
