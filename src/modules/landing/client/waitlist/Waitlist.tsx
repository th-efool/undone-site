'use client';

import { useState, useSyncExternalStore } from 'react';
import { LoadingScreen } from '@/src/client/components/global/LoadingScreen/LoadingScreen';
import { useSignup } from './useSignup';
import { WaitlistPhone } from './WaitlistPhone';
import { WaitlistWide } from './WaitlistWide';
import styles from './Waitlist.module.css';

/** Taller than wide: phones and upright tablets. Keep in step with Waitlist.module.css. */
const UPRIGHT = '(max-aspect-ratio: 11/10)';
/** What the first view looks broken without, asked for before anything else. The loading screen waits for the same. */
const FIRST = [
  { media: undefined, art: ['asleep'] },
  { media: `not all and ${UPRIGHT}`, art: ['room', 'table', 'burst', 'hole'] },
  { media: UPRIGHT, art: ['phone/sea', 'phone/whale', 'phone/hole'] },
];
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
  const [open, setOpen] = useState(false);
  const signup = useSignup(open);
  return (
    <>
      {FIRST.flatMap(({ media, art }) => art.map((name) => <link key={name} rel="preload" as="image" href={`/images/waitlist/${name}.webp`} media={media} />))}
      <LoadingScreen className={styles.curtain} onLift={() => setOpen(true)} />
      {screen !== 'phone' && <div className={styles.wide} data-held={!open || undefined}><WaitlistWide signup={signup} /></div>}
      {screen !== 'wide' && <div className={styles.phone} data-held={!open || undefined}><WaitlistPhone signup={signup} /></div>}
    </>
  );
}
