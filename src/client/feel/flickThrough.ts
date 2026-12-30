import { pace, play, SPRING, still } from '@undone/notes-board/feel';
import { buzz, rubber, swallowClick } from './still';

/** Pushes somebody aside, and the next one stands there: 1 for the next, -1 for the one before. */
export function flickThrough(
  event: React.PointerEvent,
  el: HTMLElement | null,
  step: (by: number) => void,
  options?: { canPrev?: boolean; canNext?: boolean },
) {
  if (event.button || !el) return;
  const { pointerId, clientX, clientY, pointerType } = event;
  if (pointerType === 'touch' && typeof window !== 'undefined' && (clientX < 22 || clientX > window.innerWidth - 22)) return;
  const speed = pace();
  let [by, on, latched, blocked] = [0, false, false, false];
  const lockTouch = (next: TouchEvent) => {
    if (on && next.cancelable) next.preventDefault();
  };
  const move = (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    const [x, y] = [next.clientX - clientX, next.clientY - clientY];
    if (!on) {
      if (Math.abs(x) < 8 || Math.abs(x) < Math.abs(y)) return;
      on = true;
    }
    by = x;
    blocked = (x > 0 && options?.canPrev === false) || (x < 0 && options?.canNext === false);
    speed.add(next.clientX, 0, next.timeStamp);
    const drawn = blocked ? rubber(x, 42) : x;
    if (!blocked && !latched && Math.abs(x) >= 64) {
      latched = true;
      buzz(6);
    } else if (latched && Math.abs(x) < 52) {
      latched = false;
    }
    el.style.translate = `${drawn}px 0`;
    el.style.rotate = `${Math.max(-12, Math.min(12, drawn / (blocked ? 24 : 16)))}deg`;
  };
  const end = (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    window.removeEventListener('touchmove', lockTouch);
    if (!on) return;
    swallowClick();
    const from = { translate: el.style.translate, rotate: el.style.rotate };
    el.style.translate = '';
    el.style.rotate = '';
    const [vx] = speed.now(next.timeStamp);
    const way = -Math.sign(by);
    const past = !blocked && next.type === 'pointerup' && (Math.abs(by) > 70 || (Math.abs(vx) > 0.4 && Math.sign(vx) === Math.sign(by)));
    if (!past) { play(el, [from, { translate: '0 0', rotate: '0deg' }], 340, SPRING); return; }
    buzz(8);
    if (still() || !el.animate) return step(way);
    const far = Math.max(260, el.offsetWidth * 1.4);
    const duration = Math.max(90, Math.min(175, Math.round((far - Math.abs(by)) / Math.max(0.5, Math.abs(vx)))));
    el.animate([from, { translate: `${-way * far}px 0`, rotate: `${-way * 16}deg` }], { duration, easing: 'ease-in' }).onfinish = () => {
      step(way);
      play(el, [{ translate: `${way * far}px 0`, rotate: `${way * 10}deg` }, { translate: '0 0', rotate: '0deg' }], 380, SPRING);
    };
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  window.addEventListener('touchmove', lockTouch, { passive: false });
}
