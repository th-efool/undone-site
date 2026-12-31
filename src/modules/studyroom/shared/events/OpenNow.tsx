'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useNow } from '@/src/modules/social/shared/today/time';
import { eventsQuery } from './api';
import { Faces } from './Events';
import { minutesLeft } from './times';
import styles from './Events.module.css';

/** The event that runs right now, for the front of a cohort. */
export function OpenNow({ cohortId }: { cohortId: string }) {
  const { data } = useQuery(eventsQuery(cohortId));
  const now = useNow(30_000);
  const event = data?.events.find(({ startsAt, endsAt }) => Date.parse(startsAt) <= now && Date.parse(endsAt) > now);
  // The shared account cannot go in.
  if (!event || data!.guest) return null;
  const left = minutesLeft(event.endsAt, now);
  return (
    <section className={styles.open} aria-label="Open now">
      <Image src="/images/studyrooms/scenes/lake-lodge.webp" alt="" fill unoptimized sizes="(max-width: 768px) 100vw, 336px" />
      <h2>Open now</h2>
      <p>Study with {event.host.name}, {left} minute{left === 1 ? '' : 's'} left</p>
      <Faces going={event.going} />
      <Link href={event.path} className={styles.button} data-kind="white">Join the room</Link>
    </section>
  );
}
