'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { MobileMenu } from './MobileMenu';
import { useHandPage } from './useHandPage';
import styles from './HandBar.module.css';

/** Held upright, the page is long and the header is far away. Pull back up a little and it comes to your thumb. */
export function HandBar() {
  const { data: session } = useSession();
  const [shown, setShown] = useState(false);

  useEffect(() => {
    let last = window.scrollY;
    let lowest = last;
    let rest = 0;
    const turn = () => {
      const now = window.scrollY;
      if (Math.abs(now - last) < 8) return;
      const story = document.getElementById('how-it-works')?.getBoundingClientRect();
      // Never over the first screen, which has its own header, nor over the story while it fills the screen.
      const covered = now < window.innerHeight || (story && story.top <= 0 && story.bottom >= window.innerHeight);
      // Settling back after half a swipe is not turning back.
      lowest = now > last ? now : lowest;
      setShown(lowest - now > window.innerHeight * 0.55 && !covered);
      last = now;
      window.clearTimeout(rest);
      // It leaves again by itself, so it never stays on top of a headline.
      rest = window.setTimeout(() => setShown(false), 3500);
    };
    window.addEventListener('scroll', turn, { passive: true });
    return () => { window.clearTimeout(rest); window.removeEventListener('scroll', turn); };
  }, []);

  useHandPage();

  return (
    <div className={styles.bar} data-shown={shown || undefined} inert={!shown}>
      <Link href="/" aria-label="Undone, back to the top" onClick={(event) => { event.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
        <Image src="/undone-logo-transparent.svg" alt="" width={34} height={34} /><b>UNDONE</b>
      </Link>
      <Link href={session ? '/home' : '/quest/start'} className={styles.start}>{session ? 'My quests' : 'Start'}</Link>
      <MobileMenu signedIn={Boolean(session)} />
    </div>
  );
}
