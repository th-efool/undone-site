'use client';

import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react';

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeToQuery(query: string, onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const list = window.matchMedia(query);
  list.addEventListener?.('change', onChange);
  return () => list.removeEventListener?.('change', onChange);
}

function readQuery(query: string, fallback: boolean): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return fallback;
  return window.matchMedia(query).matches;
}

/** Live media-query match. `serverValue` is used for SSR and hydration. */
function useMediaQuery(query: string, serverValue: boolean): boolean {
  return useSyncExternalStore(
    (onChange) => subscribeToQuery(query, onChange),
    () => readQuery(query, serverValue),
    () => serverValue
  );
}

/** True when the user asked for reduced motion. SSR reports false. */
export function useReducedMotionPref(): boolean {
  return useMediaQuery(REDUCED_QUERY, false);
}

/** True when the viewport is at least `minWidth` px wide. SSR reports true (desktop-first markup). */
export function useMinWidth(minWidth: number): boolean {
  return useMediaQuery(`(min-width: ${minWidth}px)`, true);
}

/** True for a precise pointer (mouse/trackpad). SSR reports false. */
export function useFinePointer(): boolean {
  return useMediaQuery('(pointer: fine)', false);
}

const noopSubscribe = () => () => {};

/** False during SSR and hydration, true afterwards on the client. */
export function useIsClient(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

/** False only in environments without IntersectionObserver (tests, very old browsers). */
function useObserverSupported(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => typeof IntersectionObserver !== 'undefined',
    () => true
  );
}

/**
 * Becomes true once the element enters the viewport and stays true.
 * Without IntersectionObserver it reports true, so every scene renders its finished state.
 */
export function useInViewOnce<T extends Element>(
  ref: RefObject<T | null>,
  options: { rootMargin?: string; threshold?: number } = {}
): boolean {
  const { rootMargin = '0px 0px -15% 0px', threshold = 0.15 } = options;
  const supported = useObserverSupported();
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || !supported) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { rootMargin, threshold }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, rootMargin, threshold, supported]);

  return seen || !supported;
}

/** Tracks whether the element is currently near the viewport (for pausing loops). */
export function useInViewLive<T extends Element>(
  ref: RefObject<T | null>,
  rootMargin = '10% 0px 10% 0px'
): boolean {
  const supported = useObserverSupported();
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || !supported) return;
    const observer = new IntersectionObserver(
      (entries) => setInView(entries.some((entry) => entry.isIntersecting)),
      { rootMargin }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, rootMargin, supported]);

  return inView || !supported;
}
