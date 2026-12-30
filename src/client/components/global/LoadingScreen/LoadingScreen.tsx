'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import styles from './LoadingScreen.module.css';

/** The longest anyone waits for art. After this the page shows with whatever has arrived. */
const PATIENCE = 6000;
/** Keep in step with the transition in the stylesheet. */
const FADE = 500;

/**
 * A broken picture counts as arrived: it is never going to get better. But `decode()` also gives up early when a `<picture>`
 * swaps in its source mid-wait, so a picture still on its way is waited for by its events.
 */
const settle = (image: HTMLImageElement) => image.decode?.().catch(() => image.complete || new Promise((done) => {
  image.addEventListener('load', done, { once: true });
  image.addEventListener('error', done, { once: true });
}));

function arrive(element: HTMLElement) {
  if (element instanceof HTMLImageElement) {
    element.loading = 'eager';
    return settle(element);
  }
  const urls = [...getComputedStyle(element).backgroundImage.matchAll(/url\("(.+?)"\)/g)];
  return Promise.all(urls.map(([, url]) => {
    const image = new Image();
    image.src = url;
    return settle(image);
  }));
}

/**
 * A plain sheet in the page's own colour that lifts once the page can be seen whole. It waits for the fonts and for every
 * `data-essential` picture (an `img`, or an element with a CSS background) on screen beside it. Mark only what the first
 * view looks broken without; the rest may arrive late. Set its colours with `--curtain` and `--curtain-ink`.
 */
export function LoadingScreen({ className = '', onLift }: { className?: string; onLift?: () => void }) {
  const screen = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'up' | 'lifting' | 'gone'>('up');
  const lifted = useRef(onLift);
  useEffect(() => { lifted.current = onLift; });

  useLayoutEffect(() => {
    const page = screen.current?.parentElement;
    if (!page) return;
    const needed = [...page.querySelectorAll<HTMLElement>('[data-essential]')].filter((element) => element.getClientRects().length > 0);
    let waiting = true;
    let fade = 0;
    const lift = (at: 'lifting' | 'gone') => {
      if (!waiting) return;
      waiting = false;
      lifted.current?.();
      setState(at);
      if (at === 'lifting') fade = window.setTimeout(() => setState('gone'), FADE);
    };
    // Coming back to a page whose art is all here: no sheet at all, not even a fade.
    if (document.fonts?.status === 'loaded' && needed.every((element) => element instanceof HTMLImageElement && element.complete && element.naturalWidth > 0)) {
      lift('gone');
      return;
    }
    const patience = window.setTimeout(() => lift('lifting'), PATIENCE);
    void Promise.all([document.fonts?.ready, ...needed.map(arrive)]).then(() => lift('lifting'));
    return () => {
      waiting = false;
      window.clearTimeout(patience);
      window.clearTimeout(fade);
    };
  }, []);

  if (state === 'gone') return null;
  return (
    <div ref={screen} className={`${styles.screen} ${className}`} data-loading-screen data-lifting={state === 'lifting' || undefined} aria-hidden="true">
      {/* The Undone mark, drawn once, for waits long enough to notice. */}
      <svg viewBox="0 0 1248 1248">
        <path d="M483 925 A405 405 0 1 1 948 748" pathLength="1" />
        <circle cx="860" cy="856" r="86" />
      </svg>
    </div>
  );
}
