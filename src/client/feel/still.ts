/** While something is held, a finger moves it and not the page behind it. */
let held = 0;
let mounts = 0;
const stay = (event: TouchEvent) => { if (held && event.cancelable) event.preventDefault(); };

/** Browsers decide at the first touch whether a page may stop the scrolling, so this has to listen before anything is held. */
export function keepStill() {
  mounts += 1;
  if (mounts === 1) document.addEventListener('touchmove', stay, { passive: false });
  return () => {
    mounts -= 1;
    if (!mounts) document.removeEventListener('touchmove', stay);
  };
}
/** Holds the page until the returned function is called. */
export function holdPage() {
  held += 1;
  let on = true;
  return () => { if (on) { on = false; held -= 1; } };
}

/**
 * The click that ends a drag or a hold is no click. Call it as the pointer comes up.
 * A finger's click is stopped at its touchend: something else may have come up under it by then.
 */
export function swallowClick() {
  const stop = (event: Event) => { if (event.cancelable) event.preventDefault(); if (event.type === 'click') event.stopPropagation(); };
  window.addEventListener('click', stop, { capture: true, once: true });
  window.addEventListener('touchend', stop, { capture: true, once: true, passive: false });
  setTimeout(() => { window.removeEventListener('click', stop, true); window.removeEventListener('touchend', stop, true); }, 80);
}

import { triggerIosTaptic } from '@/src/client/utils/haptics';

/** The further something is pulled past its end, the less it follows. */
export const rubber = (by: number, most = 90) => Math.sign(by) * most * (1 - Math.exp(-Math.abs(by) / (most * 1.6)));
export const buzz = (ms = 8) => {
  if (typeof navigator === 'undefined') return;
  if (typeof navigator.vibrate === 'function') navigator.vibrate(ms);
  else triggerIosTaptic();
};
