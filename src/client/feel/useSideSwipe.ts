import { useRef } from 'react';
import { pace, play, SPRING } from '@undone/notes-board/feel';
import { buzz, rubber } from './still';

export interface SideAction { run: () => void; /** The row leaves with the finger instead of coming back. */ away?: boolean }
const FAR = 98;
/**
 * Pulling a row sideways with a finger. The element with `data-slide` follows; the row says `data-side` (which action shows) and `data-far` (let go now and it happens).
 * Every action has to be reachable without it too.
 */
export function useSideSwipe({ left, right }: { left?: SideAction; right?: SideAction }) {
  const now = useRef<{ x: number; y: number; row: HTMLElement; slide: HTMLElement; on: boolean; by: number; far: boolean; speed: ReturnType<typeof pace> } | null>(null);
  const clear = (row: HTMLElement) => { row.removeAttribute('data-side'); row.removeAttribute('data-far'); };
  const end = (event: React.TouchEvent) => {
    const last = now.current;
    now.current = null;
    if (!last?.on) return;
    const { row, slide, by } = last;
    const [vx] = last.speed.now(event.timeStamp);
    const action = by > 0 ? right : left;
    const go = event.type === 'touchend' && action && (last.far || (Math.abs(vx) > 0.6 && Math.sign(vx) === Math.sign(by) && Math.abs(by) > 28));
    slide.style.transform = '';
    if (go && action.away) {
      const out = play(slide, [{ transform: `translateX(${by}px)` }, { transform: `translateX(${Math.sign(by) * row.offsetWidth}px)` }], 180, 'ease-out');
      const fold = play(row, [{ height: `${row.offsetHeight}px`, opacity: 1 }, { height: `${row.offsetHeight}px`, opacity: 1, offset: 0.4 }, { height: '0px', opacity: 0 }], 330);
      if (out && fold) { fold.onfinish = () => { clear(row); action.run(); }; return; }
    } else if (play(slide, [{ transform: `translateX(${by}px)` }, { transform: 'none' }], 320, SPRING)) setTimeout(() => clear(row), 220);
    else clear(row);
    if (go) action.run();
  };
  return {
    onTouchStart: (event: React.TouchEvent<HTMLElement>) => {
      const row = event.currentTarget;
      const slide = row.querySelector<HTMLElement>('[data-slide]');
      const { clientX: x, clientY: y } = event.touches[0];
      // The very edges belong to the phone's own way back.
      now.current = event.touches.length === 1 && slide && x > 20 && x < innerWidth - 20 ? { x, y, row, slide, on: false, by: 0, far: false, speed: pace() } : null;
    },
    onTouchMove: (event: React.TouchEvent) => {
      const last = now.current;
      if (!last) return;
      const { clientX, clientY } = event.touches[0];
      const [x, y] = [clientX - last.x, clientY - last.y];
      if (document.documentElement.hasAttribute('data-carrying')) { now.current = null; return; }
      if (!last.on) {
        if (Math.abs(y) > 10 && Math.abs(y) > Math.abs(x)) { now.current = null; return; }
        if (Math.abs(x) < 12 || Math.abs(x) < Math.abs(y) * 1.5) return;
        last.on = true;
      }
      last.speed.add(clientX, clientY, event.timeStamp);
      const action = x > 0 ? right : left;
      last.by = !action ? rubber(x, 26) : Math.abs(x) > FAR ? Math.sign(x) * (FAR + (Math.abs(x) - FAR) * (action.away ? 0.9 : 0.35)) : x;
      const far = !!action && Math.abs(x) > FAR;
      if (far !== last.far) buzz(far ? 10 : 5);
      last.far = far;
      last.row.dataset.side = action ? (x > 0 ? 'right' : 'left') : '';
      last.row.toggleAttribute('data-far', far);
      last.slide.style.transform = `translateX(${last.by}px)`;
    },
    onTouchEnd: end,
    onTouchCancel: end,
  };
}
