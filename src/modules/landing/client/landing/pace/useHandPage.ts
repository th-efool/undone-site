'use client';

import { useEffect } from 'react';
import { whenOpen } from '../pageOpen';
import { unfinished, type Told } from './hold';

/** What the whole page does when it is held upright, whichever section is on screen. */
export function useHandPage() {
  // The bar of the browser takes the colour the top of the page has (`--bar`), so a painting is not cut off by a white strip.
  useEffect(() => {
    if (!window.matchMedia('(max-aspect-ratio: 11/10)').matches) return;
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    const before = metas.map(({ content }) => content);
    let timer = 0;
    const paint = (color: string) => { if (color) metas.forEach((meta) => { meta.content = color; }); };
    const look = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const top = document.elementFromPoint(window.innerWidth / 2, 2);
        if (top) paint(getComputedStyle(top).getPropertyValue('--bar').trim());
      }, 120);
    };
    look();
    const changes = new MutationObserver(look);
    changes.observe(document.getElementById('main-content')!, { subtree: true, attributeFilter: ['data-at', 'data-beat', 'data-place', 'data-on'] });
    const undo = whenOpen(() => window.setTimeout(look, 1500));
    window.addEventListener('scroll', look, { passive: true });
    return () => {
      window.clearTimeout(timer);
      undo();
      changes.disconnect();
      window.removeEventListener('scroll', look);
      metas.forEach((meta, index) => { meta.content = before[index]; });
    };
  }, []);

  // One swipe is one stop (see page.module.css). Chrome lets a very hard swipe through a stop now and then, and it plans the
  // whole throw as the finger leaves. So while a finger is down only the stops next to it exist: there is no further to go.
  // While a story is still playing its scene there is nothing further down at all: that swipe finishes the scene.
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches && !window.matchMedia('(pointer: coarse)').matches) return;
    let away: HTMLElement[] = [];
    let held = false;
    let timer = 0;
    let story: Told | undefined;
    let start: Touch | null = null;
    const restore = () => { away.forEach((stop) => { stop.style.scrollSnapAlign = ''; }); away = []; };
    const settle = () => {
      window.clearTimeout(timer);
      if (!held && away.length) timer = window.setTimeout(restore, 180);
    };
    const grab = (event: TouchEvent) => {
      if (event.target instanceof Element && event.target.closest('dialog[open], [data-scroller]')) return;
      window.clearTimeout(timer);
      restore();
      held = true;
      start = event.touches.length === 1 ? event.touches[0] : null;
      story = unfinished();
      const from = window.scrollY;
      // Close to a stop, as when the last swipe is still settling, counts as being there.
      const near = window.innerHeight * 0.25;
      const stops = [...document.querySelectorAll<HTMLElement>('#hero, #faq, #main-content [data-stop]')]
        .filter((stop) => stop.getClientRects().length && getComputedStyle(stop).scrollSnapAlign !== 'none')
        .map((stop) => ({ stop, at: stop.getBoundingClientRect().top + from }));
      const next = story
        ? stops.reduce((best, { at }) => (Math.abs(at - from) < Math.abs(best - from) ? at : best), Infinity)
        : Math.min(...stops.filter(({ at }) => at > from + near).map(({ at }) => at));
      const last = Math.max(...stops.filter(({ at }) => at < from - near).map(({ at }) => at));
      away = stops.filter(({ at }) => at > next + 2 || at < last - 2).map(({ stop }) => stop);
      away.forEach((stop) => { stop.style.scrollSnapAlign = 'none'; });
    };
    const move = (event: TouchEvent) => {
      if (!story || !start || event.touches.length !== 1) return;
      const [x, y] = [event.touches[0].clientX - start.clientX, event.touches[0].clientY - start.clientY];
      if (y >= 0 || Math.abs(x) > -y) { start = null; return; }
      if (event.cancelable) event.preventDefault();
      story.finish();
      start = null;
    };
    const release = (event: TouchEvent) => { if (!event.touches.length) { held = false; settle(); } };
    // A tap may be on a link to somewhere far away.
    const tap = () => { window.clearTimeout(timer); restore(); };
    window.addEventListener('touchstart', grab, { passive: true });
    window.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', release, { passive: true });
    window.addEventListener('touchcancel', release, { passive: true });
    window.addEventListener('scroll', settle, { passive: true });
    window.addEventListener('click', tap, true);
    return () => {
      tap();
      window.removeEventListener('touchstart', grab);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', release);
      window.removeEventListener('touchcancel', release);
      window.removeEventListener('scroll', settle);
      window.removeEventListener('click', tap, true);
    };
  }, []);
}
