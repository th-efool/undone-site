'use client';

import { useSyncExternalStore } from 'react';
import { AccountButton } from '@/src/client/mobile/screens/Home/components/AccountButton';
import styles from './HomeHero.module.css';

const emptySubscribe = () => () => {};

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 5 || hour >= 17) return 'Good evening';
  return hour < 12 ? 'Good morning' : 'Good afternoon';
}

export function HomeHero({ userName }: { userName?: string }) {
  // The server does not know the learner's local time, so the greeting settles after hydration.
  const greeting = useSyncExternalStore(emptySubscribe, getGreeting, () => 'Hello');
  const firstName = userName?.trim().split(/\s+/)[0];

  return (
    <header className={styles.hero}>
      <div className={styles.greetingRow}>
        <p>{greeting}{firstName ? `, ${firstName}` : ''}</p>
        <span className={styles.account}><AccountButton /></span>
      </div>
      <h1 className={styles.headline}>A little <em>curiosity</em> goes a long way.</h1>
    </header>
  );
}
