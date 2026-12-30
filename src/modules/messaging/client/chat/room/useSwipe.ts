import { useRef } from 'react';
import { pace, play, SPRING } from '@undone/notes-board/feel';
import { buzz, rubber } from '@/src/client/feel/still';

const FAR = 52;
/** Pulling a bubble to the right answers it. The bubble follows the finger without React drawing anything, and springs back. */
export function useSwipe(done: (line: HTMLElement) => void) {
  const now = useRef<{ x: number; y: number; line: HTMLElement; hold: HTMLElement; on: boolean; far: boolean; pull: number; speed: ReturnType<typeof pace> } | null>(null);
  const end = (event: React.TouchEvent) => {
    const last = now.current;
    now.current = null;
    if (!last?.on) return;
    const { line, hold, pull } = last;
    hold.style.transform = '';
    line.removeAttribute('data-pulled');
    play(hold, [{ transform: `translateX(${pull}px)` }, { transform: 'none' }], 360, SPRING);
    if (event.type === 'touchend' && (last.far || (pull > 24 && last.speed.now(event.timeStamp)[0] > 0.6))) done(line);
  };
  return {
    onTouchStart: ({ touches, target }: React.TouchEvent) => {
      const element = target as HTMLElement;
      const hold = element.closest<HTMLElement>('[data-hold]');
      const line = hold?.closest<HTMLElement>('[role=article]');
      now.current = touches.length === 1 && touches[0].clientX > 20 && hold && line && !element.closest('[role=slider], pre') ? { x: touches[0].clientX, y: touches[0].clientY, line, hold, on: false, far: false, pull: 0, speed: pace() } : null;
    },
    onTouchMove: ({ touches, timeStamp }: React.TouchEvent) => {
      const start = now.current;
      if (!start) return;
      if (document.documentElement.hasAttribute('data-carrying')) { now.current = null; return; }
      const x = touches[0].clientX - start.x;
      const y = Math.abs(touches[0].clientY - start.y);
      if (!start.on) { if (y > 12) now.current = null; if (x < 12 || x < y * 1.6) return; start.on = true; }
      start.speed.add(touches[0].clientX, 0, timeStamp);
      start.pull = Math.max(0, rubber(x, 110));
      const far = start.pull > FAR;
      if (far && !start.far) buzz(8);
      start.far = far;
      start.hold.style.transform = `translateX(${start.pull}px)`;
      if (start.pull > 20) start.line.dataset.pulled = far ? 'far' : ''; else start.line.removeAttribute('data-pulled');
    },
    onTouchEnd: end,
    onTouchCancel: end,
  };
}
