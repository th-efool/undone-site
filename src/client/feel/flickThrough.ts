import { pace, play, SPRING, still } from '@undone/notes-board/feel';
import { buzz } from './still';

/** Pushes somebody aside, and the next one stands there: 1 for the next, -1 for the one before. */
export function flickThrough(event: React.PointerEvent, el: HTMLElement | null, step: (by: number) => void) {
  if (event.button || !el) return;
  const { pointerId, clientX, clientY } = event;
  const speed = pace();
  let [by, on] = [0, false];
  const move = (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    const [x, y] = [next.clientX - clientX, next.clientY - clientY];
    if (!on) {
      if (Math.abs(x) < 8 || Math.abs(x) < Math.abs(y)) return;
      on = true;
    }
    by = x;
    speed.add(next.clientX, 0, next.timeStamp);
    el.style.translate = `${x}px 0`;
    el.style.rotate = `${Math.max(-12, Math.min(12, x / 16))}deg`;
  };
  const end = (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    if (!on) return;
    const from = { translate: el.style.translate, rotate: el.style.rotate };
    el.style.translate = '';
    el.style.rotate = '';
    const [vx] = speed.now(next.timeStamp);
    const way = -Math.sign(by);
    if (next.type !== 'pointerup' || !(Math.abs(by) > 70 || (Math.abs(vx) > 0.4 && Math.sign(vx) === Math.sign(by)))) { play(el, [from, { translate: '0 0', rotate: '0deg' }], 340, SPRING); return; }
    buzz(8);
    if (still() || !el.animate) return step(way);
    const far = Math.max(260, el.offsetWidth * 1.4);
    el.animate([from, { translate: `${-way * far}px 0`, rotate: `${-way * 16}deg` }], { duration: 130, easing: 'ease-in' }).onfinish = () => {
      step(way);
      play(el, [{ translate: `${way * far}px 0`, rotate: `${way * 10}deg` }, { translate: '0 0', rotate: '0deg' }], 380, SPRING);
    };
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}
