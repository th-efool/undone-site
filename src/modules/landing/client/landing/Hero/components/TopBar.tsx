'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { ArrowUp } from 'lucide-react';
import { MobileMenu } from './MobileMenu';
import styles from './TopBar.module.css';

/** Fingers and wheels tremble: this many pixels is a decision. */
const MEANT = 24;

/**
 * The header is a long way up. Turn back, even a little, and it comes to you, and stays until you go on down.
 * It follows the hand and not the page: the page also moves by itself, when it settles on a picture or waits for a story.
 */
export function TopBar() {
  const { data: session } = useSession();
  const [shown, setShown] = useState(false);

  useEffect(() => {
    let from: { x: number; y: number } | null = null;
    let pushed = 0;
    let last = window.scrollY;
    // The first screen has a header of its own.
    const atTop = () => window.scrollY < 80;
    const blocked = () =>
      document.documentElement.hasAttribute('data-page-held') || Boolean(document.querySelector('dialog[open]'));
    const turn = (up: boolean) => setShown(up && !atTop() && !blocked());

    const down = ({ touches }: TouchEvent) => {
      if (blocked()) { from = null; return; }
      from = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null;
    };
    const move = ({ touches }: TouchEvent) => {
      if (!from || touches.length !== 1 || blocked()) return;
      const [x, y] = [touches[0].clientX - from.x, touches[0].clientY - from.y];
      if (Math.abs(y) < MEANT || Math.abs(x) > Math.abs(y)) return;
      turn(y > 0);
      from = { x: touches[0].clientX, y: touches[0].clientY };
    };
    const wheel = ({ deltaY, ctrlKey }: WheelEvent) => {
      if (ctrlKey || !deltaY || blocked()) return;
      pushed = Math.sign(pushed) === Math.sign(deltaY) ? pushed + deltaY : deltaY;
      if (Math.abs(pushed) >= MEANT) turn(pushed < 0);
    };
    const key = ({ key: name }: KeyboardEvent) => {
      if (blocked()) return;
      if (['ArrowUp', 'PageUp'].includes(name)) turn(true);
      if (['ArrowDown', 'PageDown', 'End'].includes(name)) turn(false);
    };
    const scroll = () => {
      const by = window.scrollY - last;
      last = window.scrollY;
      if (atTop()) setShown(false);
      // The scrollbar, or a link: further at once than a hand gets.
      else if (Math.abs(by) > window.innerHeight * 0.8) setShown(by < 0);
    };
    window.addEventListener('touchstart', down, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('wheel', wheel, { passive: true });
    window.addEventListener('keydown', key);
    window.addEventListener('scroll', scroll, { passive: true });
    return () => {
      window.removeEventListener('touchstart', down);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key);
      window.removeEventListener('scroll', scroll);
    };
  }, []);

  return (
    <div className={styles.bar} data-shown={shown || undefined} inert={!shown}>
      <Link href={session ? '/home' : '/'} className={styles.brand} aria-label="Undone"><Image src="/undone-logo-transparent.svg" alt="" width={34} height={34} /><b>UNDONE</b></Link>
      {/* At once: the way back is as long as the way here. */}
      <button type="button" className={styles.up} onClick={() => window.scrollTo({ top: 0, behavior: 'instant' })}><ArrowUp aria-hidden="true" />Top</button>
      <Link href={session ? '/home' : '/waitlist'} className={styles.start}>{session ? 'My Quests' : 'Join Waitlist'}</Link>
      <MobileMenu signedIn={Boolean(session)} />
    </div>
  );
}
