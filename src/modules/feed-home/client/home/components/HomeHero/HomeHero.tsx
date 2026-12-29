'use client';

import { useSyncExternalStore } from 'react';
import { SlidersHorizontal } from 'lucide-react';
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
  const firstName = userName?.trim().split(/\s+/)[0];

  return (
    <header className={styles.hero}>
      <div className={styles.greetingRow}>
        <p>{greeting}{firstName ? `, ${firstName}` : ''}</p>
        <div className={styles.actions}>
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
