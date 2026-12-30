'use client';

import { useSyncExternalStore } from 'react';
import { Moon, SlidersHorizontal, Sun } from 'lucide-react';
import { useTheme } from '@/src/client/hooks/useTheme';
import { AccountButton } from '@/src/client/mobile/screens/Home/components/AccountButton';
import styles from './HomeHero.module.css';

const emptySubscribe = () => () => {};

export function greetingNow() {
  const hour = new Date().getHours();
  if (hour < 5 || hour >= 17) return 'Good evening';
  return hour < 12 ? 'Good morning' : 'Good afternoon';
}

export function HomeHero({ userName, onCustomise }: { userName?: string; onCustomise?: () => void }) {
  // The server does not know the learner's local time, so the greeting settles after hydration.
  const greeting = useSyncExternalStore(emptySubscribe, greetingNow, () => 'Hello');
  const { isDark, toggleTheme, mounted } = useTheme();
  const firstName = userName?.trim().split(/\s+/)[0];

  return (
    <header className={styles.hero}>
      <div className={styles.greetingRow}>
        <p>{greeting}{firstName ? `, ${firstName}` : ''}</p>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.themeBtn}
            onClick={toggleTheme}
            aria-label={mounted && isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={mounted && isDark ? 'Light mode' : 'Dark mode'}
          >
            {mounted && isDark ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
          </button>
          {onCustomise && (
            <button type="button" className={styles.customiseBtn} onClick={onCustomise}>
              <SlidersHorizontal size={14} aria-hidden="true" />
              <span>Customise</span>
            </button>
          )}
          <span className={styles.account}><AccountButton /></span>
        </div>
      </div>
      <h1 className={styles.headline}>A little <em>curiosity</em> goes a long way.</h1>
    </header>
  );
}
