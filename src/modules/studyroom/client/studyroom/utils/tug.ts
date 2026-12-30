'use client';

import type { PointerEvent } from 'react';
import { hang, pace, play, still } from '@undone/notes-board/feel';
import { rubber, swallowClick } from '@/src/client/feel/still';

/** Something that floats can be pulled about on its string, and swings back when it is let go. A finger pulls it sideways only, so that the page still scrolls. */
export function tug(event: PointerEvent<HTMLElement>, el: HTMLElement | null) {
  if (event.button || !el || still()) return;
  const { pointerId, clientX, clientY } = event;
  const finger = event.pointerType !== 'mouse';
  // On a phone its words stand right beside it.
  const FAR = finger ? 46 : 130;
  const swing = hang(finger ? 5 : 8);
  const speed = pace();
  let [x, y, last, frame, on] = [0, 0, 0, 0, false];
  const tick = () => {
    swing.push(x - last);
    last = x;
    el.style.translate = `${rubber(x, FAR)}px ${finger ? 0 : rubber(y, FAR)}px`;
    el.style.rotate = `${swing.step().angle.toFixed(2)}deg`;
    frame = requestAnimationFrame(tick);
  };
  const move = (next: globalThis.PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    [x, y] = [next.clientX - clientX, next.clientY - clientY];
    speed.add(next.clientX, next.clientY, next.timeStamp);
    if (on || Math.hypot(x, y) < 7) return;
    if (finger && Math.abs(x) < Math.abs(y)) { stop(); return; }
    on = true;
    window.getSelection()?.removeAllRanges();
    frame = requestAnimationFrame(tick);
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
  };
  const end = (next: globalThis.PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    stop();
    if (!on) return;
    swallowClick();
    const from = { translate: el.style.translate, rotate: el.style.rotate };
    const [dx, dy] = [rubber(x, FAR), finger ? 0 : rubber(y, FAR)];
    const [vx, vy] = speed.now(next.timeStamp);
    // A throw goes a little further first.
    const over = { x: dx + Math.max(-60, Math.min(60, vx * 50)), y: finger ? 0 : dy + Math.max(-60, Math.min(60, vy * 50)) };
    const turn = Math.max(-6, Math.min(6, dx / 14));
    el.style.translate = '';
    el.style.rotate = '';
    play(el, [
      from,
      { translate: `${over.x}px ${over.y}px`, rotate: `${turn}deg`, offset: 0.14, easing: 'ease-in-out' },
      { translate: `${dx * -0.32}px ${dy * -0.32}px`, rotate: `${turn * -0.6}deg`, offset: 0.42, easing: 'ease-in-out' },
      { translate: `${dx * 0.13}px ${dy * 0.13}px`, rotate: `${turn * 0.3}deg`, offset: 0.66, easing: 'ease-in-out' },
      { translate: `${dx * -0.04}px ${dy * -0.04}px`, rotate: `${turn * -0.1}deg`, offset: 0.85, easing: 'ease-in-out' },
      { translate: '0 0', rotate: '0deg' },
    ], 1250, 'ease-out');
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}
/** Pictures and links would otherwise be dragged by the browser itself. */
export const noDrag = (event: { preventDefault: () => void }) => event.preventDefault();
