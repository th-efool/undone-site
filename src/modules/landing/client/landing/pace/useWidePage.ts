'use client';

import { useEffect } from 'react';
import { GLIDE, stopsOf } from './cadence';
import { createRide, type Road } from './ride';

const WIDE = '(min-aspect-ratio: 11/10) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';
/** How far each key pushes, in screens. */
const KEYS: Record<string, number> = { ArrowDown: 0.12, PageDown: 0.5, ' ': 0.5, ArrowUp: -0.12, PageUp: -0.5 };

/** Something under the pointer that scrolls by itself, or a page that is covered by a dialog, keeps its own wheel. */
function busy(target: EventTarget | null, way: number): boolean {
  if (getComputedStyle(document.body).overflowY === 'hidden') return true;
  for (let node = target instanceof Element ? target : null; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
    if (node.matches('[role="dialog"]')) return true;
    if (node.scrollHeight <= node.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(node).overflowY)) continue;
    if (way > 0 ? node.scrollTop + node.clientHeight < node.scrollHeight - 1 : node.scrollTop > 0) return true;
  }
  return false;
}

/**
 * The wheel, the trackpad and the keys move the page through `createRide`. The last section, with the questions, scrolls
 * freely. The scrollbar, links and the Home and End keys are left alone.
 */
export function useWidePage() {
  useEffect(() => {
    const wide = window.matchMedia(WIDE);
    const ride = createRide();
    /** Not on a phone, and not while the loading screen is up. */
    const asleep = () => !wide.matches || 'pageHeld' in document.documentElement.dataset;
    let frame = 0;
    let before = 0;
    let shown = 0;
    let road: Road | null = null;

    const top = (node: Element) => node.getBoundingClientRect().top + window.scrollY;
    /** Measured once for every ride, because the page does not change under it. */
    const look = (): Road => {
      const last = document.getElementById('faq');
      const free = last ? Math.round(top(last)) : Infinity;
      const end = document.documentElement.scrollHeight - window.innerHeight;
      const stops = stopsOf([...document.querySelectorAll<HTMLElement>('#hero, #main-content section[id]')]
        .filter((node) => node.getClientRects().length)
        .map((node) => ({ top: top(node), height: node.offsetHeight, rests: node.dataset.rests ? JSON.parse(node.dataset.rests) : undefined })), window.innerHeight);
      return { stops: stops.filter(({ y }) => y <= Math.min(free, end)), free, end, screen: window.innerHeight };
    };
    const halt = () => { cancelAnimationFrame(frame); frame = 0; road = null; ride.stop(); };
    const tick = (time: number) => {
      // Something else moved the page, such as the scrollbar or a link: it is theirs now.
      if (Math.abs(window.scrollY - shown) > 2) return halt();
      const y = ride.after(Math.min(50, Math.max(1, time - before)), time);
      before = time;
      window.scrollTo({ top: y, behavior: 'instant' });
      shown = window.scrollY;
      if (ride.moving()) frame = requestAnimationFrame(tick);
      else halt();
    };
    const run = () => {
      if (frame) return;
      shown = window.scrollY;
      before = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const push = (size: number, soft: boolean) => {
      ride.push(window.scrollY, size, performance.now(), road ??= look(), soft);
      if (ride.moving()) run();
      else road = null;
    };

    const onWheel = (event: WheelEvent) => {
      if (asleep() || event.ctrlKey || event.shiftKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (busy(event.target, Math.sign(event.deltaY))) return;
      event.preventDefault();
      const size = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaMode === 2 ? event.deltaY * window.innerHeight : event.deltaY;
      push(size, Math.abs(size) < 50 || Math.abs((event as WheelEvent & { wheelDeltaY: number }).wheelDeltaY) % 120 !== 0);
    };
    const onKey = (event: KeyboardEvent) => {
      const size = (KEYS[event.key] ?? 0) * (event.key === ' ' && event.shiftKey ? -1 : 1);
      if (!size || asleep() || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as Element;
      if (target.closest('input, textarea, select, [contenteditable], [role="dialog"], [role="slider"]') || (event.key === ' ' && target.closest('button, a, summary')) || busy(target, Math.sign(size))) return;
      event.preventDefault();
      push(size * window.innerHeight, false);
    };
    // A button that goes somewhere on the page moves it at the same pace.
    const onGlide = (event: Event) => {
      if (asleep()) return;
      event.preventDefault();
      ride.glideTo(window.scrollY, (event as CustomEvent<number>).detail, road ??= look());
      run();
    };
    window.addEventListener(GLIDE, onGlide);
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    // A click, a drag on the scrollbar or a finger takes the page out of our hands.
    window.addEventListener('pointerdown', halt, true);
    window.addEventListener('mousedown', halt, true);
    window.addEventListener('resize', halt);
    return () => {
      halt();
      window.removeEventListener(GLIDE, onGlide);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', halt, true);
      window.removeEventListener('mousedown', halt, true);
      window.removeEventListener('resize', halt);
    };
  }, []);
}
