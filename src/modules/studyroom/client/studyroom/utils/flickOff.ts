import type React from 'react';
import { pace, play, SPRING, still } from '@undone/notes-board/feel';

/** A notice is flicked away: up, or to a side. A small pull comes back. */
export function flickOff(event: React.PointerEvent<HTMLElement>, onGone: () => void) {
  const el = event.currentTarget;
  if (event.button || (event.target as Element).closest('button')) return;
  const { clientX, clientY, pointerId } = event;
  let [x, y] = [0, 0];
  const speed = pace();
  const at = () => `${x}px ${y}px`;
  const move = (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    [x, y] = [next.clientX - clientX, Math.min(6, next.clientY - clientY)];
    speed.add(next.clientX, next.clientY, next.timeStamp);
    el.style.translate = at();
  };
  const end = (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    const [vx, vy] = speed.now(next.timeStamp);
    const from = at();
    el.style.translate = '';
    const gone = next.type === 'pointerup' && (Math.abs(x) > 90 || y < -26 || (Math.abs(vx) > 0.5 && Math.abs(x) > 20) || (vy < -0.4 && y < -10));
    if (!gone) { play(el, [{ translate: from }, { translate: '0 0' }], 300, SPRING); return; }
    if (still() || !el.animate) return onGone();
    const to = Math.abs(x) > Math.abs(y) ? `${Math.sign(x) * (innerWidth / 2 + 200)}px ${y}px` : `${x}px -120px`;
    el.animate([{ translate: from }, { translate: to, opacity: 0 }], { duration: 180, easing: 'ease-out', fill: 'forwards' }).onfinish = onGone;
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}
