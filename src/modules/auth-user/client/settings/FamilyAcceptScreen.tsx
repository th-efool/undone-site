'use client';

import React, { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import styles from './PlanSettings.module.css';

export function FamilyAcceptScreen() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token') ?? '';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/family/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not join family plan.');
      setDone(true);
      setTimeout(() => router.push('/settings/plans?tab=family'), 800);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join family plan.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className={`${styles.plans} ${styles.invite}`}>
      <div className={styles.sectionCard}>
        <h1>Join Family Plan</h1>
        <p>Accepting this invitation grants your account the shared Pro or Elite benefits of the family owner.</p>
        {error && <div className={`${styles.banner} ${styles.errorBanner}`}>{error}</div>}
        {done ? (
          <div className={styles.banner}>Joined Family Plan! Redirecting to Settings...</div>
        ) : (
          <button type="button" className={styles.primaryBtn} disabled={busy || !token} onClick={() => void accept()}>
            {busy ? 'Joining...' : 'Accept Family Invite'}
          </button>
        )}
      </div>
    </main>
  );
}
