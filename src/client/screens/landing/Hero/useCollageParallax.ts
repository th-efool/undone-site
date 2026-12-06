'use client';

import { useEffect, type RefObject } from 'react';

const ENABLE_QUERY = '(min-width: 1024px) and (pointer: fine) and (prefers-reduced-motion: no-preference)';

/**
 * Drives the hero's 2.5D diorama. Writes normalized pointer position (--px, --py in -1..1)
 * and scroll drift (--sy in 0..1) onto the hero root; CSS multiplies them by each paper's depth.
 * Disabled on small screens, coarse pointers and reduced motion (vars stay at 0).
 */
export function useCollageParallax(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const query = window.matchMedia(ENABLE_QUERY);
    let frame = 0;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let active = false;

    const reset = () => {
      node.style.setProperty('--px', '0');
      node.style.setProperty('--py', '0');
      node.style.setProperty('--sy', '0');
    };

    const tick = () => {
      // Eased follow so the papers drift instead of snapping to the cursor.
      currentX += (targetX - currentX) * 0.08;
      currentY += (targetY - currentY) * 0.08;
      node.style.setProperty('--px', currentX.toFixed(4));
      node.style.setProperty('--py', currentY.toFixed(4));
      const settled = Math.abs(targetX - currentX) < 0.001 && Math.abs(targetY - currentY) < 0.001;
      frame = settled ? 0 : window.requestAnimationFrame(tick);
    };
    const kick = () => {
      if (!frame) frame = window.requestAnimationFrame(tick);
    };

    const onPointerMove = (event: PointerEvent) => {
      targetX = (event.clientX / window.innerWidth) * 2 - 1;
      targetY = (event.clientY / window.innerHeight) * 2 - 1;
      kick();
    };
    const onScroll = () => {
      const progress = Math.min(1, Math.max(0, window.scrollY / Math.max(1, node.offsetHeight)));
      node.style.setProperty('--sy', progress.toFixed(4));
    };

    const enable = () => {
      if (active) return;
      active = true;
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    };
    const disable = () => {
      if (!active) return;
      active = false;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      targetX = targetY = currentX = currentY = 0;
      reset();
    };
    const sync = () => (query.matches ? enable() : disable());

    sync();
    query.addEventListener?.('change', sync);
    return () => {
      query.removeEventListener?.('change', sync);
      disable();
    };
  }, [ref]);
}
