import { pace, play, SPRING, still } from '@undone/notes-board/feel';
import { rubber, swallowClick } from './still';

/** Something that lies on top of something else and can be pulled down and off it, with a finger or the mouse. */
export function pullOff(event: React.PointerEvent<HTMLElement>, gone: () => void) {
  if (event.button) return;
  const el = event.currentTarget;
  const { pointerId, clientX, clientY } = event;
  const speed = pace();
  let [by, on] = [0, false];
  const move = (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    const down = next.clientY - clientY;
    if (!on) {
      if (Math.abs(down) < 6 || Math.abs(next.clientX - clientX) > Math.abs(down)) return;
      on = true;
    }
    speed.add(0, next.clientY, next.timeStamp);
    by = down > 0 ? down : rubber(down, 14);
    el.style.transform = `translateY(${by}px)`;
    el.style.opacity = `${1 - Math.min(0.7, Math.max(0, by) / 70)}`;
  };
  const end = (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    if (!on) return;
    swallowClick();
    const away = next.type === 'pointerup' && (by > 30 || (by > 8 && speed.now(next.timeStamp)[1] > 0.5));
    if (away && still()) return gone();
    const out = away ? el.animate?.([{ transform: `translateY(${by}px)`, opacity: el.style.opacity }, { transform: 'translateY(90px)', opacity: 0 }], { duration: 130, easing: 'ease-in', fill: 'forwards' }) : null;
    if (out) { out.onfinish = gone; return; }
    el.style.transform = '';
    el.style.opacity = '';
    if (away) gone(); else play(el, [{ transform: `translateY(${by}px)` }, { transform: 'none' }], 300, SPRING);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}
