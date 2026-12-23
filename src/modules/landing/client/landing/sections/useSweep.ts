'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/** One value from 0 to 1 that the visitor drags. It plays once by itself when it comes into view, and stops at a touch. */
export function useSweep(rest: number, moves: { to: number; ms: number }[], start: number) {
  const root = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(rest);
  const stop = useRef<() => void>(() => {});
  const script = useRef({ moves, start });

  useEffect(() => {
    const node = root.current;
    if (!node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const { moves: steps, start: begin } = script.current;
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      let step = 0;
      let from = begin;
      let since = performance.now() + 500;
      const tick = (time: number) => {
        const x = Math.min(1, Math.max(0, (time - since) / steps[step].ms));
        setValue(from + (steps[step].to - from) * x * x * (3 - 2 * x));
        if (x === 1) {
          from = steps[step].to;
          since = time + 450;
          step += 1;
        }
        if (step < steps.length) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }, { threshold: 0.45 });
    const ready = requestAnimationFrame(() => setValue(begin));
    seen.observe(node);
    stop.current = () => { seen.disconnect(); cancelAnimationFrame(frame); };
    return () => { cancelAnimationFrame(ready); stop.current(); };
  }, []);

  const drag = useCallback((next: number) => {
    stop.current();
    setValue(next);
  }, []);

  return { root, value, drag };
}
