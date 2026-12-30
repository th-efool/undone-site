'use client';

import { useLayoutEffect } from 'react';

const ROUND = 20;
const CLOSE = 3;

/** Panels that stand against each other become one shape: a corner is only round where nothing touches it. */
export function useJoins(key: unknown) {
  useLayoutEffect(() => {
    const panels = () => [...document.querySelectorAll<HTMLElement>('[data-panel]:not([hidden]):not([data-panel="clock"])')];
    const join = () => {
      const all = panels().filter((el) => !el.hasAttribute('data-held')).map((el) => ({ el, box: el.getBoundingClientRect() }));
      for (const { el, box } of all) {
        const corner = (left: boolean, top: boolean) => {
          const [x, y] = [left ? box.left : box.right, top ? box.top : box.bottom];
          const [ix, iy] = [x + (left ? CLOSE : -CLOSE), y + (top ? CLOSE : -CLOSE)];
          return all.some(({ el: other, box: o }) => other !== el && (
            (Math.abs((top ? o.bottom : o.top) - y) < CLOSE && ix > o.left && ix < o.right)
            || (Math.abs((left ? o.right : o.left) - x) < CLOSE && iy > o.top && iy < o.bottom)
          )) ? 0 : ROUND;
        };
        el.style.borderRadius = `${corner(true, true)}px ${corner(false, true)}px ${corner(false, false)}px ${corner(true, false)}px`;
      }
    };
    join();
    // Once more when they have stopped moving.
    const timer = setTimeout(join, 400);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(join);
    panels().forEach((el) => observer?.observe(el));
    window.addEventListener('resize', join);
    return () => { clearTimeout(timer); observer?.disconnect(); window.removeEventListener('resize', join); };
  }, [key]);
}
