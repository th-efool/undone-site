'use client';

import React, { useRef } from 'react';
import Link from 'next/link';
import { ChevronRight, Menu, X } from 'lucide-react';
import { pullOff } from '@/src/client/feel/pullOff';
import styles from './MobileMenu.module.css';

const LINKS = [
  { label: 'How it works', href: '#how-it-works' },
  { label: 'With friends', href: '#community' },
  { label: 'Good to know', href: '#faq' },
  { label: 'Microlearning', href: '/features/microlearning' },
  { label: 'AI study planner', href: '/features/ai-study-planner' },
];

/** The menu wherever the header has no room for its links, phones and tablets alike: the header links, the waitlist, contact and legal pages in one bottom sheet. */
export function MobileMenu({ signedIn }: { signedIn: boolean }) {
  const sheetRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const resetPanel = () => {
    const panel = panelRef.current;
    if (!panel) return;
    panel.getAnimations?.().forEach((anim) => anim.cancel());
    panel.style.transform = '';
    panel.style.opacity = '';
  };
  const close = () => {
    sheetRef.current?.close();
    resetPanel();
  };
  const open = () => {
    resetPanel();
    sheetRef.current?.showModal();
  };

  return (
    <div className={styles.root}>
      <button
        type="button"
        className={styles.trigger}
        aria-label="Open menu"
        aria-haspopup="dialog"
        onClick={open}
      >
        <Menu size={28} strokeWidth={1.8} aria-hidden="true" />
      </button>

      <dialog
        ref={sheetRef}
        role="dialog"
        className={styles.sheet}
        aria-label="Menu"
        onClose={resetPanel}
        onClick={(event) => event.target === event.currentTarget && close()}
      >
        <div
          ref={panelRef}
          className={styles.panel}
          onPointerDown={(event) => {
            if (window.innerWidth < 600 && (sheetRef.current?.scrollTop ?? 0) <= 1) {
              pullOff(event, close);
            }
          }}
        >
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

          <Link href={signedIn ? '/home' : '/waitlist'} className={styles.primary} onClick={close}>
            {signedIn ? 'Open my quests' : 'Join Waitlist'}
          </Link>
          <p className={styles.legal}>
            <a href="mailto:support@undone.in?subject=Interested%20in%20Undone" onClick={close}>Contact us</a>
            <Link href="/policy" onClick={close}>Privacy</Link>
            <Link href="/terms" onClick={close}>Terms</Link>
          </p>
        </div>
      </dialog>
    </div>
  );
}
