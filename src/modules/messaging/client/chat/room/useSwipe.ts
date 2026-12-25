import { useRef } from 'react';

const FAR = 58;
/** Pulling a bubble to the right answers it. The bubble follows the finger without React drawing anything. */
export function useSwipe(done: (line: HTMLElement) => void) {
  const now = useRef<{ x: number; y: number; line: HTMLElement | null; on: boolean; far: boolean } | null>(null);
  const move = (pull: number) => { const line = now.current?.line; if (!line) return; (line.querySelector<HTMLElement>('[data-hold]')!).style.transform = pull ? `translateX(${pull}px)` : ''; line.toggleAttribute('data-pulled', pull > FAR * 0.6); };
  const end = () => {
    const last = now.current;
    move(0);
    now.current = null;
    if (last?.on && last.far && last.line) done(last.line);
  };
  return {
    onTouchStart: ({ touches, target }: React.TouchEvent) => {
      const element = target as HTMLElement;
      now.current = touches.length === 1 && !element.closest('[role=slider], pre') ? { x: touches[0].clientX, y: touches[0].clientY, line: element.closest<HTMLElement>('[role=article]'), on: false, far: false } : null;
    },
    onTouchMove: ({ touches }: React.TouchEvent) => {
      const start = now.current;
      if (!start?.line) return;
      const x = touches[0].clientX - start.x;
      const y = Math.abs(touches[0].clientY - start.y);
      if (!start.on) { if (y > 12) now.current = null; if (x < 14 || x < y * 1.6) return; start.on = true; }
      const pull = Math.max(0, Math.min(76, x * 0.75));
      if (pull > FAR && !start.far) navigator.vibrate?.(8);
      start.far = pull > FAR;
      move(pull);
    },
    onTouchEnd: end,
    onTouchCancel: end,
  };
}
