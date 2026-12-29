import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react';

import { coast, pace, play, sparks } from '../feel';

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

const matches = (query: string) => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches;

export const reducedMotion = () => matches('(prefers-reduced-motion: reduce)');

export function vibrate(ms = 8) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // Unsupported or blocked by browser permissions.
  }
}

/** Resolves when the animation ends, or straight away when motion is reduced. */
export async function animate(el: HTMLElement | null, frames: Keyframe[], duration: number) {
  if (!el?.animate || reducedMotion()) return;
  await el.animate(frames, { duration, easing: EASE, fill: 'forwards' }).finished.catch(() => undefined);
}

const PHONE = '(max-width: 768px)';

export function usePhone() {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia?.(PHONE);
      media?.addEventListener('change', notify);
      return () => media?.removeEventListener('change', notify);
    },
    () => matches(PHONE),
    () => false,
  );
}

/**
 * Slides cards to their new place after a render, and fades in new ones. Reads offsets, not
 * rectangles, so scrolling and running animations do not count as movement.
 * Skips full-board FLIP measurement above 120 cards so 1,000-card boards never thrash layout.
 */
export function useCardMotion(
  track: RefObject<HTMLElement | null>,
  landed: RefObject<string | null>,
  cardCount = 0,
  flightClass = '',
) {
  const places = useRef<Map<string, { left: number; top: number; list: HTMLElement | null }> | null>(null);

  useLayoutEffect(() => {
    if (cardCount > 120 || reducedMotion()) {
      landed.current = null;
      places.current = null;
      return;
    }
    const root = track.current;
    if (!root) return;
    const nodes = root.querySelectorAll<HTMLElement>('[data-card]:not([data-lifted])');
    if (nodes.length > 120) {
      landed.current = null;
      places.current = null;
      return;
    }
    const before = places.current;
    const now = new Map<string, { left: number; top: number; list: HTMLElement | null }>();
    let flights = 0;
    nodes.forEach((el) => {
      const id = el.dataset.card!;
      const place = { left: el.offsetLeft, top: el.offsetTop, list: el.closest<HTMLElement>('[data-list]') };
      now.set(id, place);
      if (!before || !el.animate || landed.current === id) return;
      const old = before.get(id);
      if (old && old.left === place.left) {
        if (old.top === place.top) return;
        el.animate([{ transform: `translateY(${old.top - place.top}px)` }, { transform: 'none' }], {
          duration: 200,
          easing: EASE,
        });
      } else if (old && old.list?.isConnected && old.list !== place.list && flightClass && flights < 12) {
        // To another column: a picture of it flies over, as lists cut off what leaves them.
        flights += 1;
        const home = old.list.getBoundingClientRect();
        const to = el.getBoundingClientRect();
        const clone = el.cloneNode(true) as HTMLElement;
        clone.removeAttribute('data-card');
        clone.classList.add(flightClass);
        clone.setAttribute('aria-hidden', 'true');
        Object.assign(clone.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, listStyle: 'none' });
        const [dx, dy] = [home.left + old.left - old.list.offsetLeft - to.left, home.top - old.list.scrollTop + old.top - old.list.offsetTop - to.top];
        (root.parentElement ?? root).append(clone);
        const flight = play(clone, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: `translate(${dx / 2}px, ${dy / 2 - 14}px) rotate(${dx < 0 ? 2.5 : -2.5}deg)`, offset: 0.4 }, { transform: 'none' }], 360);
        if (!flight) return clone.remove();
        flight.onfinish = flight.oncancel = () => clone.remove();
        el.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 350 });
      } else if (!old) {
        el.animate(
          [
            { opacity: 0, transform: 'scale(0.97)' },
            { opacity: 1, transform: 'none' },
          ],
          {
            duration: 180,
            easing: EASE,
          },
        );
      }
    });
    landed.current = null;
    places.current = now;
  });
}

/** A card arrived where things are done. */
export function cheer(root: HTMLElement | null, id: string, colours: readonly string[]) {
  setTimeout(() => {
    const el = [...(root?.querySelectorAll<HTMLElement>('[data-card]') ?? [])].find((one) => one.dataset.card === id);
    const box = el?.getBoundingClientRect();
    if (box?.width && box.right > 0 && box.left < innerWidth && box.top < innerHeight) sparks(box.left + 22, box.top + Math.min(24, box.height / 2), colours);
  }, 330);
}

/** With a mouse, the empty part of the board can be dragged sideways, and slides on when it is let go. `view` names what is shown, nothing where this is off. */
export function usePan(track: RefObject<HTMLElement | null>, view: string) {
  useEffect(() => {
    const el = track.current;
    if (!el || !view) return;
    let stop = () => {};
    const down = (e: PointerEvent) => {
      stop();
      if (e.button || e.pointerType !== 'mouse' || el.scrollWidth <= el.clientWidth || (e.target as Element).closest('[data-card], header, button, input, textarea, select, a, [popover], [data-no-drag], [contenteditable]')) return;
      const box = el.getBoundingClientRect();
      // The scroll bars stay scroll bars.
      if (e.clientY > box.top + el.clientHeight || e.clientX > box.left + el.clientWidth) return;
      const list = (e.target as Element).closest<HTMLElement>('[data-list]');
      if (list && e.clientX > list.getBoundingClientRect().left + list.clientWidth) return;
      const [from, x] = [el.scrollLeft, e.clientX];
      const speed = pace();
      let moved = false;
      const off = new AbortController();
      window.addEventListener('pointermove', (p) => {
        speed.add(p.clientX, 0);
        if (!moved && Math.abs(p.clientX - x) < 5) return;
        moved = true;
        document.getSelection()?.removeAllRanges();
        el.style.cursor = 'grabbing';
        el.scrollLeft = from + x - p.clientX;
      }, { signal: off.signal });
      window.addEventListener('selectstart', (p) => p.preventDefault(), { signal: off.signal });
      for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => {
        off.abort();
        el.style.cursor = '';
        if (moved) stop = coast(speed.now(), (dx) => { el.scrollLeft -= dx; });
      }, { signal: off.signal });
    };
    const halt = () => stop();
    el.addEventListener('pointerdown', down);
    el.addEventListener('wheel', halt, { passive: true });
    return () => {
      stop();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('wheel', halt);
    };
  }, [track, view]);
}
