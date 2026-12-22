import { useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react';

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

const matches = (query: string) => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches;

export const reducedMotion = () => matches('(prefers-reduced-motion: reduce)');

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
 */
export function useCardMotion(track: RefObject<HTMLElement | null>, landed: RefObject<string | null>) {
  const places = useRef<Map<string, { left: number; top: number }> | null>(null);

  useLayoutEffect(() => {
    const before = places.current;
    const now = new Map<string, { left: number; top: number }>();
    const still = reducedMotion();
    track.current?.querySelectorAll<HTMLElement>('[data-card]:not([data-lifted])').forEach((el) => {
      const id = el.dataset.card!;
      const place = { left: el.offsetLeft, top: el.offsetTop };
      now.set(id, place);
      if (!before || still || !el.animate || landed.current === id) return;
      const old = before.get(id);
      if (old && old.left === place.left) {
        if (old.top === place.top) return;
        el.animate([{ transform: `translateY(${old.top - place.top}px)` }, { transform: 'none' }], {
          duration: 220,
          easing: EASE,
        });
      } else {
        el.animate(
          [
            { opacity: 0, transform: 'scale(0.97)' },
            { opacity: 1, transform: 'none' },
          ],
          {
            duration: 220,
            easing: EASE,
          },
        );
      }
    });
    landed.current = null;
    places.current = now;
  });
}
