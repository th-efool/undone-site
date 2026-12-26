'use client';

import Link from 'next/link';
import { Check } from 'lucide-react';
import { useChange } from './api';
import { DOORS_MS, type CohortEvent } from './contracts';
import styles from './Events.module.css';

/** Into the room once its doors are open; before that, whether I come. */
export function EventButton({ event, cohortId, now }: { event: CohortEvent; cohortId: string; now: number }) {
  const { mutate, isPending } = useChange(cohortId);
  if (now >= Date.parse(event.startsAt) - DOORS_MS) return <Link href={event.path} className={styles.button} data-kind="main">Join</Link>;
  return (
    <button type="button" className={styles.button} data-kind={event.iAmGoing ? 'going' : 'soft'} aria-pressed={event.iAmGoing} disabled={isPending} onClick={() => mutate({ id: event.id, going: !event.iAmGoing })}>
      {event.iAmGoing ? <><Check aria-hidden="true" />Going</> : 'I’ll be there'}
    </button>
  );
}
