import { useEffect } from 'react';
import { hang, pace, still } from '@undone/notes-board/feel';
import { buzz, holdPage, keepStill, swallowClick } from './still';

const HOLD_MS = 180;
/**
 * Somebody in a picture can be picked up: they hang from the pointer, fall when let go, and hop back to their place.
 * `onDrop` gets what was under them and says whether it took them.
 */
export function usePickUp(onDrop?: (id: string | undefined, under: Element | null) => boolean) {
  useEffect(keepStill, []);
  return (event: React.PointerEvent<HTMLElement>) => {
    const el = event.currentTarget;
    if (event.button || still() || el.hasAttribute('data-up')) return;
    const { pointerId, clientX, clientY } = event;
    const touch = event.pointerType !== 'mouse';
    let [x, y] = [clientX, clientY];
    let up = false;
    let frame = 0;
    let last = x;
    let free = () => {};
    const swing = hang(16);
    const speed = pace();
    const lift = () => {
      up = true;
      el.setAttribute('data-up', '');
      free = holdPage();
      if (touch) buzz(12);
      const tick = () => {
        swing.push((x - last) * 1.4);
        last = x;
        el.style.translate = `${x - clientX}px ${y - clientY}px`;
        el.style.rotate = `${swing.step().angle.toFixed(2)}deg`;
        frame = requestAnimationFrame(tick);
      };
      el.style.transformOrigin = '50% 12%';
      frame = requestAnimationFrame(tick);
    };
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      x = next.clientX;
      y = next.clientY;
      speed.add(x, y, next.timeStamp);
      if (up || Math.hypot(x - clientX, y - clientY) < 7) return;
      if (touch) stop(); else lift();
    };
    const timer = touch ? setTimeout(lift, HOLD_MS) : undefined;
    const stop = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      free();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
    const end = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      const was = up;
      stop();
      if (!was) return;
      swallowClick();
      const taken = next.type === 'pointerup' && onDrop?.(el.dataset.person, document.elementsFromPoint(x, y).find((one) => !el.contains(one)) ?? null);
      const [dx, dy] = [x - clientX, y - clientY];
      const angle = el.style.rotate || '0deg';
      const clear = () => { el.style.translate = ''; el.style.rotate = ''; el.style.transformOrigin = ''; el.removeAttribute('data-up'); };
      if (taken) { clear(); return; }
      fall(el, { dx, dy, angle, vx: speed.now(next.timeStamp)[0] }, clear);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
}

/** Down to the ground with a bounce, then home in a few hops. */
function fall(el: HTMLElement, { dx, dy, angle, vx }: { dx: number; dy: number; angle: string; vx: number }, done: () => void) {
  const frames: Keyframe[] = [{ translate: `${dx}px ${dy}px`, rotate: angle, scale: '1', easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' }];
  const drop = Math.max(120, Math.sqrt(Math.abs(Math.min(0, dy))) * 22);
  // A throw carries them on, but never out of the picture.
  const frame = el.offsetParent?.getBoundingClientRect();
  const home = el.getBoundingClientRect();
  const goes = dx + Math.max(-160, Math.min(160, vx * 180));
  const x = frame ? Math.max(frame.left - (home.left - dx) - home.width * 0.3, Math.min(frame.right - (home.right - dx) + home.width * 0.3, goes)) : goes;
  const hops = Math.min(5, Math.max(1, Math.round(Math.abs(x) / 70)));
  const times = [0, drop, drop + 110];
  frames.push({ translate: `${x}px 0`, rotate: '0deg', scale: '1.12 0.84' }, { translate: `${x}px ${-Math.min(26, Math.abs(dy) * 0.12)}px`, rotate: '0deg', scale: '0.97 1.04' }, { translate: `${x}px 0`, rotate: '0deg', scale: '1' });
  times.push(times[2] + 130);
  if (Math.abs(x) > 6) for (let hop = 1; hop <= hops; hop += 1) {
    const from = x * (1 - (hop - 1) / hops);
    const to = x * (1 - hop / hops);
    frames.push({ translate: `${(from + to) / 2}px -22px`, rotate: `${x > 0 ? -5 : 5}deg`, scale: '0.98 1.03', easing: 'ease-in' }, { translate: `${to}px 0`, rotate: '0deg', scale: '1.05 0.94', easing: 'ease-out' });
    times.push(times.at(-1)! + 105, times.at(-1)! + 210);
  }
  frames.push({ translate: '0 0', rotate: '0deg', scale: '1' });
  times.push(times.at(-1)! + 90);
  const all = times.at(-1)!;
  el.style.transformOrigin = '50% 100%';
  const moves = el.animate(frames.map((one, index) => ({ ...one, offset: times[index] / all })), { duration: all });
  el.style.translate = '';
  el.style.rotate = '';
  moves.onfinish = moves.oncancel = done;
}
