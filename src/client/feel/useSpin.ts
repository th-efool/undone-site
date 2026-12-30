import { useCallback } from 'react';
import { pace, still } from '@undone/notes-board/feel';

/** Something round that a finger or the mouse can spin. It slows down by itself and always ends with its front to me. Returns a ref for it. */
export function useSpin() {
  return useCallback((el: HTMLElement | null) => {
    if (!el || still()) return;
    let [angle, turn, frame] = [0, 0, 0];
    const put = () => { el.style.transform = `perspective(700px) rotateY(${angle.toFixed(1)}deg)`; };
    const run = () => {
      const front = Math.round(angle / 360) * 360;
      // Fast: it only slows down. Slow: the front draws it in.
      if (Math.abs(turn) > 7) turn *= 0.982; else turn = (turn + (front - angle) * 0.012) * 0.93;
      angle += turn;
      put();
      if (Math.abs(turn) < 0.05 && Math.abs(front - angle) < 0.3) { angle = 0; el.style.transform = ''; return; }
      frame = requestAnimationFrame(run);
    };
    const down = (event: PointerEvent) => {
      if (event.button) return;
      event.preventDefault();
      cancelAnimationFrame(frame);
      const speed = pace();
      let [x, moved] = [event.clientX, 0];
      el.setPointerCapture(event.pointerId);
      const move = (next: PointerEvent) => { const by = next.clientX - x; x = next.clientX; moved += Math.abs(by); angle += by * 0.9; speed.add(x, 0, next.timeStamp); put(); };
      const up = (next: PointerEvent) => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        // A tap gives it one turn.
        turn = moved < 5 ? 19 : Math.max(-34, Math.min(34, speed.now(next.timeStamp)[0] * 15));
        frame = requestAnimationFrame(run);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    };
    el.addEventListener('pointerdown', down);
    return () => { cancelAnimationFrame(frame); el.removeEventListener('pointerdown', down); };
  }, []);
}
