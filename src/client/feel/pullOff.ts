import { pace, play, SPRING, still } from '@undone/notes-board/feel';
import { buzz, rubber, swallowClick } from './still';

/** Something that lies on top of something else and can be pulled down and off it, with a finger or the mouse. */
export function pullOff(event: React.PointerEvent<HTMLElement>, gone: () => void) {
  if (event.button) return;
  const el = event.currentTarget;
  const { pointerId, clientX, clientY } = event;
  const speed = pace();
  let [by, on, latched] = [0, false, false];
  const lockTouch = (next: TouchEvent) => {
    if (on && next.cancelable) next.preventDefault();
  };
  const move = (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    const down = next.clientY - clientY;
    if (!on) {
      if (Math.abs(down) < 6 || Math.abs(next.clientX - clientX) > Math.abs(down)) return;
      on = true;
    }
    speed.add(0, next.clientY, next.timeStamp);
    by = down > 0 ? (down <= 96 ? down : 96 + rubber(down - 96, 120)) : rubber(down, 28);
    if (!latched && by >= 36) {
      latched = true;
      buzz(6);
    } else if (latched && by < 30) {
      latched = false;
      buzz(4);
    }
    const scale = 1 - Math.min(0.03, Math.max(0, by) / 2200);
    el.style.transform = `translateY(${by}px) scale(${scale.toFixed(4)})`;
    el.style.opacity = `${1 - Math.min(0.7, Math.max(0, by) / 90)}`;
  };
  const end = (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    window.removeEventListener('touchmove', lockTouch);
    if (!on) return;
    swallowClick();
    const vy = speed.now(next.timeStamp)[1];
    const away = next.type === 'pointerup' && (by > 34 || (by > 8 && vy > 0.45));
    if (away && still()) return gone();
    const duration = Math.max(85, Math.min(210, Math.round((130 - Math.min(100, by)) / Math.max(0.45, vy))));
    const out = away ? el.animate?.([{ transform: el.style.transform, opacity: el.style.opacity }, { transform: 'translateY(96px) scale(0.97)', opacity: 0 }], { duration, easing: 'ease-in', fill: 'forwards' }) : null;
    if (out) { out.onfinish = gone; return; }
    const from = el.style.transform;
    el.style.transform = '';
    el.style.opacity = '';
    if (away) gone(); else play(el, [{ transform: from }, { transform: 'none' }], 300, SPRING);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  window.addEventListener('touchmove', lockTouch, { passive: false });
}
