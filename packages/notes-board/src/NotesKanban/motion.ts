import { useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react';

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
) {
  const places = useRef<Map<string, { left: number; top: number }> | null>(null);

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
    const now = new Map<string, { left: number; top: number }>();
    nodes.forEach((el) => {
      const id = el.dataset.card!;
      const place = { left: el.offsetLeft, top: el.offsetTop };
      now.set(id, place);
      if (!before || !el.animate || landed.current === id) return;
      const old = before.get(id);
      if (old && old.left === place.left) {
        if (old.top === place.top) return;
        el.animate([{ transform: `translateY(${old.top - place.top}px)` }, { transform: 'none' }], {
          duration: 200,
          easing: EASE,
        });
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
