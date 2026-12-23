'use client';

import { useEffect, useRef, useState } from 'react';

/** True from the first time the element is this much on screen. */
export function useSeen<T extends HTMLElement>(threshold = 0.3) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      watch.disconnect();
      setSeen(true);
    }, { threshold });
    watch.observe(node);
    return () => watch.disconnect();
  }, [threshold]);
  return { ref, seen };
}
