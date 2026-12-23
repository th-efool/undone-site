'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { whenOpen } from '../pageOpen';
import styles from './Screens.module.css';

/** Taller than wide: phones and upright tablets. Keep in step with Screens.module.css. */
const UPRIGHT = '(max-aspect-ratio: 11/10)';

const watch = (changed: () => void) => {
  const query = window.matchMedia(UPRIGHT);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
};

/**
 * Two different compositions of one section: `wide` to look at, `hand` to hold. The server cannot know the screen, so it
 * sends both and the stylesheet shows the right one at once. As soon as the page is alive only that one is kept.
 */
export function Screens({ wide, hand }: { wide: ReactNode; hand: ReactNode }) {
  const screen = useSyncExternalStore(watch, () => (window.matchMedia(UPRIGHT).matches ? 'hand' : 'wide'), () => 'both');
  const holder = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  // Pictures of a section wait for section 1 to be complete and then until they are two screens away, so nothing competes
  // with what the visitor is looking at.
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      watcher.disconnect();
      setNear(true);
    }, { rootMargin: '200% 0px' });
    const close = whenOpen(() => { const section = holder.current?.firstElementChild; if (section) watcher.observe(section); });
    return () => { close(); watcher.disconnect(); };
  }, [screen]);
  return (
    <>
      {screen !== 'hand' && <div ref={holder} className={styles.wide} data-near={near || undefined}>{wide}</div>}
      {screen !== 'wide' && <div ref={screen === 'both' ? null : holder} className={styles.hand} data-near={near || undefined}>{hand}</div>}
    </>
  );
}
