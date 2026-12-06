'use client';

import React, { useEffect, useRef } from 'react';

export type SkyTone = 'dawn' | 'day' | 'dusk' | 'night';

/**
 * Fixed sky behind the landing page. Any element can declare `data-sky="dawn|day|dusk|night"`;
 * the deepest declared element crossing the viewport's middle sets the tone on the
 * closest `.lx-root`. CSS cross-fades the layers, so the page feels like a day passing.
 */
export function DaySky() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current?.closest<HTMLElement>('.lx-root');
    if (!root) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      const probe = window.innerHeight * 0.5;
      const candidates = root.querySelectorAll<HTMLElement>('[data-sky]');
      let tone: string | null = null;
      for (const node of candidates) {
        if (node === root) continue;
        const rect = node.getBoundingClientRect();
        // Later matches are deeper or further down the document, so they win.
        if (rect.top <= probe && rect.bottom > probe) tone = node.dataset.sky ?? tone;
      }
      const next = tone ?? 'dawn';
      if (root.dataset.sky !== next) root.dataset.sky = next;
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={ref} className="lx-sky" aria-hidden="true">
      <div className="lx-sky__layer lx-sky__layer--dawn" />
      <div className="lx-sky__layer lx-sky__layer--day" />
      <div className="lx-sky__layer lx-sky__layer--dusk" />
      <div className="lx-sky__layer lx-sky__layer--night" />
      <div className="lx-sky__stars" />
      <div className="lx-sky__sun" />
    </div>
  );
}
