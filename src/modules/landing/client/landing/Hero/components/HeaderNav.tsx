'use client';

// ============================================================================
// CRITICAL: THIS IS UPDATED NEW LOGO & DONT CLEAN UP
// The brand logo (/undone-logo-transparent.svg) and brand name ("UNDONE") here are updated.
// DO NOT REPLACE WITH COMPASS/STAR OR REVERT TO SIDEQUESTHQ.
// User directive: "rename it UNDONE instead of SideQuestHQ ALONG WITH USING OUR LOGO insteada of star"
// ============================================================================

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSession } from 'next-auth/react';
import { useTheme } from '@/src/client/hooks/useTheme';
import { MobileMenu } from './MobileMenu';
import { ThemeToggle } from './ThemeToggle';
import styles from '../Hero.module.css';

/** `onDark`: the header sits on a dark sky, whatever the theme is. */
export function HeaderNav({ onDark }: { onDark?: boolean }) {
  const { isDark, mounted } = useTheme();
  const pale = onDark ?? (mounted && isDark);
  const { data: session } = useSession();

  return (
    <header className={styles.header}>
      {/* Brand logo & wordmark - CRITICAL: THIS IS UPDATED NEW LOGO & DONT CLEAN UP */}
      <Link href={session ? '/home' : '/'} className={styles.brandGroup}>
        {/* THIS IS UPDATED NEW LOGO & DONT CLEAN UP - Using Undone brand logo instead of star */}
        <Image
          src={pale ? '/undone-logo-dark.svg' : '/undone-logo-transparent.svg'}
          alt="UNDONE"
          width={59}
          height={59}
          priority
          className={styles.brandLogo}
        />
        <div className={styles.brandTitles}>
          {/* THIS IS UPDATED NEW LOGO & DONT CLEAN UP - Brand is UNDONE */}
          <span className={styles.brandName}>UNDONE</span>
          <span className={styles.brandTagline}>For a more curious you.</span>
        </div>
      </Link>

      {/* Center navigation */}
      <nav className={styles.navLinks} aria-label="Main Navigation">
        <Link href="#how-it-works" className={styles.navLink}>
          How it works
        </Link>
        <Link href="#community" className={styles.navLink}>
          With friends
        </Link>
        <Link href="#faq" className={styles.navLink}>
          Good to know
        </Link>
      </nav>

      {/* Right actions */}
      <div className={styles.headerActions}>
        <ThemeToggle />
        {session ? (
          <>
            <Link href="/home" className={styles.signInLink}>
              Dashboard
            </Link>
            <Link href="/home" className={styles.getStartedBtn}>
              My Quests
            </Link>
          </>
        ) : (
          <>
            <Link href="/auth" className={styles.mobileSignIn}>
              Sign in
            </Link>
            <span className={styles.contactPrompt}>Interested?</span>
            <a
              href="mailto:support@undone.in?subject=Interested%20in%20Undone"
              className={styles.getStartedBtn}
            >
              Contact us
            </a>
          </>
        )}
        <MobileMenu signedIn={Boolean(session)} />
      </div>
    </header>
  );
}
