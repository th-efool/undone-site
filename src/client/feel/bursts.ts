import { play, SETTLE, sparks, still } from '@undone/notes-board/feel';

function drawn(emoji: string, x: number, y: number, size: number) {
  const one = document.createElement('span');
  one.textContent = emoji;
  one.setAttribute('aria-hidden', 'true');
  Object.assign(one.style, { position: 'fixed', zIndex: '1400', left: `${x - size / 2}px`, top: `${y - size / 2}px`, width: `${size}px`, fontSize: `${size * 0.8}px`, lineHeight: `${size}px`, textAlign: 'center', pointerEvents: 'none', fontFamily: "'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', sans-serif" });
  document.body.append(one);
  return one;
}
const ends = (one: HTMLElement, moves?: Animation) => { if (moves) moves.onfinish = moves.oncancel = () => one.remove(); else one.remove(); };

/** An emoji opens up where it was given, and a few small ones rise from it. */
export function bloom(emoji: string, x: number, y: number) {
  if (still() || !document.body.animate) return;
  const big = drawn(emoji, x, y, 76);
  ends(big, play(big, [{ transform: 'scale(0.2)', opacity: 0 }, { transform: 'scale(1.25)', opacity: 1, offset: 0.3 }, { transform: 'scale(1)', opacity: 1, offset: 0.55 }, { transform: 'translateY(-46px) scale(0.7)', opacity: 0 }], 720, 'ease-out'));
  for (let n = 0; n < 6; n += 1) {
    const small = drawn(emoji, x, y, 22 + (n % 3) * 5);
    const away = (n - 2.5) * 22;
    ends(small, small.animate([{ transform: 'scale(0)', opacity: 0 }, { transform: `translate(${away * 0.6}px, ${-30 - (n % 2) * 18}px) rotate(${away / 3}deg)`, opacity: 1, offset: 0.35 }, { transform: `translate(${away}px, ${-96 - (n % 3) * 24}px) rotate(${away / 2}deg) scale(0.6)`, opacity: 0 }], { duration: 760 + n * 50, delay: 70, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)', fill: 'backwards' }));
  }
}

/** An emoji goes from where it was picked to where it belongs, in an arc. */
export function toss(emoji: string, from: DOMRect, to: { x: number; y: number }, landed?: () => void) {
  if (still() || !document.body.animate) return landed?.();
  const at = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const one = drawn(emoji, at.x, at.y, 40);
  const [dx, dy] = [to.x - at.x, to.y - at.y];
  const flight = one.animate([{ transform: 'scale(1.1)' }, { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 60}px) scale(1.35) rotate(${dx > 0 ? 14 : -14}deg)`, offset: 0.45 }, { transform: `translate(${dx}px, ${dy}px) scale(0.5)` }], { duration: 400, easing: 'ease-in-out' });
  flight.onfinish = () => { one.remove(); landed?.(); };
}

/** Somebody shakes a little: they were nudged. */
export const wobble = (el?: Element | null) => play(el, [{ rotate: '0deg' }, { rotate: '-6deg' }, { rotate: '5deg' }, { rotate: '-4deg' }, { rotate: '2deg' }, { rotate: '0deg' }], 620, 'ease-in-out');
/** Something new is pressed down and comes up again. */
export const squash = (el?: Element | null) => play(el, [{ scale: '1 1' }, { scale: '1.07 0.9' }, { scale: '0.96 1.05' }, { scale: '1 1' }], 420, SETTLE);
/** Up and down again: somebody was poked. */
export const hop = (el?: Element | null) => play(el, [{ translate: '0 0', scale: '1 1' }, { translate: '0 0', scale: '1.08 0.88', offset: 0.16 }, { translate: '0 -34px', scale: '0.95 1.05', offset: 0.45 }, { translate: '0 0', scale: '1.07 0.92', offset: 0.76 }, { translate: '0 0', scale: '1 1' }], 560, 'ease-in-out');
/** The button gives, and a few dots fly off it. */
export function cheer(el: Element) {
  squash(el);
  const { x, y, width, height } = el.getBoundingClientRect();
  sparks(x + width / 2, y + height / 2, ['#ffd475', '#1f2a8f', '#e9a39b', '#1c7a54']);
}
