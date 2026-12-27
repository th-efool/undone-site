'use client';

import { useEffect } from 'react';

/** Marks every section that is off screen with `data-away`, and page.module.css pauses whatever moves in it. */
export function useAway() {
  useEffect(() => {
    const watch = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) target.toggleAttribute('data-away', !isIntersecting);
    });
    document.querySelectorAll('#hero, #main-content section[id]').forEach((section) => watch.observe(section));
    return () => watch.disconnect();
  }, []);
}
