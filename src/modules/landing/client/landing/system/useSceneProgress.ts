'use client';

import { useScroll, type MotionValue } from 'framer-motion';
import type { RefObject } from 'react';

/**
 * Scroll progress (0 → 1) of a tall "pinned" scene: 0 when its top reaches the viewport top,
 * 1 when its bottom reaches the viewport bottom. Pair with a `position: sticky` stage inside.
 */
export function useSceneProgress(ref: RefObject<HTMLElement | null>): MotionValue<number> {
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  return scrollYProgress;
}

/**
 * Piecewise-linear, clamped mapping (like framer's array-form useTransform).
 * Use it inside function-form `useTransform(mv, (v) => mapRange(v, input, output))`:
 * the array form left some values stale in this page, the function form updates reliably.
 */
export function mapRange(value: number, input: readonly number[], output: readonly number[]): number {
  if (value <= input[0]) return output[0];
  const last = input.length - 1;
  if (value >= input[last]) return output[last];
  for (let i = 1; i <= last; i++) {
    if (value <= input[i]) {
      const span = input[i] - input[i - 1] || 1;
      const t = (value - input[i - 1]) / span;
      return output[i - 1] + (output[i] - output[i - 1]) * t;
    }
  }
  return output[last];
}

/** Progress while the element travels through the viewport (enter bottom → leave top). */
export function useTravelProgress(ref: RefObject<HTMLElement | null>): MotionValue<number> {
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  return scrollYProgress;
}
