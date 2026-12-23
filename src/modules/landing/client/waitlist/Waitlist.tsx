'use client';

import { useSyncExternalStore } from 'react';
import { useSignup } from './useSignup';
import { WaitlistPhone } from './WaitlistPhone';
import { WaitlistWide } from './WaitlistWide';
import styles from './Waitlist.module.css';

/** Taller than wide: phones and upright tablets. Keep in step with Waitlist.module.css. */
const UPRIGHT = '(max-aspect-ratio: 11/10)';
const watch = (changed: () => void) => {
  const query = window.matchMedia(UPRIGHT);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
};

/**
 * Two separate designs of one page, sharing only what they do. The server cannot know the screen, so it sends both and the
 * stylesheet shows the right one at once. As soon as the page is alive only that one is kept.
 */
export function Waitlist() {
  const screen = useSyncExternalStore(watch, () => (window.matchMedia(UPRIGHT).matches ? 'phone' : 'wide'), () => 'both');
  const signup = useSignup();
  return (
    <>
      {screen !== 'phone' && <div className={styles.wide}><WaitlistWide signup={signup} /></div>}
      {screen !== 'wide' && <div className={styles.phone}><WaitlistPhone signup={signup} /></div>}
    </>
  );
}
