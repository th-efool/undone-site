'use client';

import React, { useRef } from 'react';
import Link from 'next/link';
import { ChevronRight, Menu, X } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';
import styles from './MobileMenu.module.css';

const LINKS = [
  { label: 'How it works', href: '#how-it-works' },
  { label: 'With friends', href: '#community' },
  { label: 'Good to know', href: '#faq' },
  { label: 'Microlearning', href: '/features/microlearning' },
  { label: 'AI study planner', href: '/features/ai-study-planner' },
];

/** The menu wherever the header has no room for its links, phones and tablets alike: the header links, contact, theme and legal pages in one bottom sheet. */
export function MobileMenu({ signedIn }: { signedIn: boolean }) {
  const sheetRef = useRef<HTMLDialogElement>(null);
  const close = () => sheetRef.current?.close();

  return (
    <div className={styles.root}>
      <button
        type="button"
        className={styles.trigger}
        aria-label="Open menu"
        aria-haspopup="dialog"
        onClick={() => sheetRef.current?.showModal()}
      >
        <Menu size={28} strokeWidth={1.8} aria-hidden="true" />
      </button>

      <dialog
        ref={sheetRef}
        className={styles.sheet}
        aria-label="Menu"
        onClick={(event) => event.target === event.currentTarget && close()}
      >
        <div className={styles.panel}>
          <span className={styles.handle} aria-hidden="true" />
          <div className={styles.top}>
            <span className={styles.title}>Menu</span>
            <button type="button" className={styles.close} aria-label="Close menu" onClick={close}>
              <X size={22} aria-hidden="true" />
            </button>
          </div>

          <nav aria-label="Site">
            {LINKS.map(({ label, href }) => (
              <Link key={label} href={href} className={styles.link} onClick={close}>
                {label}
                <ChevronRight size={18} aria-hidden="true" />
              </Link>
            ))}
          </nav>

          <div className={styles.theme}>
            <span>Appearance</span>
            <ThemeToggle />
          </div>

          <Link href={signedIn ? '/home' : '/auth'} className={styles.primary}>
            {signedIn ? 'Open my quests' : 'Start learning'}
          </Link>
          <p className={styles.legal}>
            <a href="mailto:support@undone.in?subject=Interested%20in%20Undone">Contact us</a>
            <Link href="/policy">Privacy</Link>
            <Link href="/terms">Terms</Link>
          </p>
        </div>
      </dialog>
    </div>
  );
}
