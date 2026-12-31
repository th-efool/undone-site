'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { OPEN_ROOMS } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import { useOpenRooms } from '@/src/modules/studyroom/shared/studyroom/useOpenRooms';
import type { EventLine } from '@/src/modules/studyroom/shared/events/contracts';
import { dayText, timeText } from '@/src/modules/studyroom/shared/events/times';
import styles from './HomeStudyRooms.module.css';

async function getEvents(signal: AbortSignal): Promise<EventLine[]> {
  const response = await fetch('/api/studyroom?format=v2&tab=discover&limit=1&events', { signal });
  if (!response.ok) throw new Error(`Failed to load events (${response.status})`);
  return (await response.json())?.events ?? [];
}

/** The way into the study rooms: my event of today, then the busiest always-open rooms. The doors work even when the checks fail. */
export function HomeStudyRooms() {
  const rooms = useOpenRooms();
  const { data: events, dataUpdatedAt } = useQuery({ queryKey: ['home', 'events'], queryFn: ({ signal }) => getEvents(signal), staleTime: 60_000, retry: false, meta: { silent: true } });
  const event = events?.find(({ startsAt }) => Date.parse(startsAt) <= dataUpdatedAt || dayText(startsAt, dataUpdatedAt) === 'Today');
  const here = (slug: string) => rooms.find((room) => room.slug === slug)?.here ?? 0;
  const doors = [...OPEN_ROOMS].sort((a, b) => here(b.slug) - here(a.slug)).slice(0, event ? 1 : 2);

  return (
    <section className={styles.card} aria-labelledby="study-rooms">
      <Image src="/images/studyrooms/scenes/lake-day.webp" alt="" width={672} height={378} unoptimized sizes="(max-width: 768px) 100vw, 336px" className={styles.scene} />
      <div className={styles.text}>
        <h2 id="study-rooms">Study rooms</h2>
        <ul>
          {event && <li><Link href={event.path} prefetch={false}><i aria-hidden="true" /><span>{event.title}</span> {Date.parse(event.startsAt) <= dataUpdatedAt ? 'now' : timeText(event.startsAt)}</Link></li>}
          {doors.map(({ slug, title }) => (
            <li key={slug}>
              <Link href={`/studyroom/${slug}`} prefetch={false}><i aria-hidden="true" /><span>{title}</span> {here(slug) > 0 ? `${here(slug)} here` : 'Go in'}</Link>
            </li>
          ))}
        </ul>
      </div>
      <Link href="/studyroom" className={styles.door} aria-label="Open study rooms"><ArrowRight size={18} aria-hidden="true" /></Link>
    </section>
  );
}
