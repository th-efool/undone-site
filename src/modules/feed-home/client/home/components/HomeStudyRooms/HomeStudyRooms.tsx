'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import type { StudyRoomCardDTO } from '@/src/modules/studyroom/shared/studyroom/contracts';
import styles from './HomeStudyRooms.module.css';

async function getRooms(signal: AbortSignal): Promise<StudyRoomCardDTO[]> {
  const response = await fetch('/api/studyroom?format=v2&tab=discover&limit=4', { signal });
  if (!response.ok) throw new Error(`Failed to load study rooms (${response.status})`);
  const data = await response.json();
  return Array.isArray(data) ? data : data?.rooms ?? [];
}

/** The way into the study rooms. Rooms with people in them are named; the door works even when the check fails. */
export function HomeStudyRooms() {
  const { data: rooms } = useQuery({
    queryKey: ['home', 'study-rooms'],
    queryFn: ({ signal }) => getRooms(signal),
    staleTime: 60_000,
    retry: false,
  });
  const live = (rooms ?? [])
    .filter((room) => room.onlineCount > 0)
    .sort((a, b) => b.onlineCount - a.onlineCount)
    .slice(0, 2);

  return (
    <section className={styles.card} aria-labelledby="study-rooms">
      <Image src="/images/studyrooms/scenes/library.webp" alt="" fill sizes="(max-width: 768px) 100vw, 336px" className={styles.scene} />
      <div className={styles.text}>
        <h2 id="study-rooms">Study rooms</h2>
        {live.length === 0 && <p>{rooms ? 'The desk is yours.' : 'Focus together, live.'}</p>}
        {live.length > 0 && (
          <ul>
            {live.map((room) => (
              <li key={room.id || room.slug}>
                <Link href={`/studyroom/${room.slug}`}><i aria-hidden="true" /><span>{room.title}</span> {room.onlineCount} online</Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Link href="/studyroom" className={styles.door} aria-label="Open study rooms"><ArrowRight size={18} aria-hidden="true" /></Link>
    </section>
  );
}
