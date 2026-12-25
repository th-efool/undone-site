'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { OPEN_ROOMS } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import { useOpenRooms } from '@/src/modules/studyroom/shared/studyroom/useOpenRooms';
import styles from './HomeStudyRooms.module.css';

/** The way into the study rooms: the two busiest always-open ones by name. The doors work even when the check fails. */
export function HomeStudyRooms() {
  const rooms = useOpenRooms();
  const here = (slug: string) => rooms.find((room) => room.slug === slug)?.here ?? 0;
  const doors = [...OPEN_ROOMS].sort((a, b) => here(b.slug) - here(a.slug)).slice(0, 2);

  return (
    <section className={styles.card} aria-labelledby="study-rooms">
      <Image src="/images/studyrooms/scenes/lake-lodge.webp" alt="" fill sizes="(max-width: 768px) 100vw, 336px" className={styles.scene} />
      <div className={styles.text}>
        <h2 id="study-rooms">Study rooms</h2>
        <ul>
          {doors.map(({ slug, title }) => (
            <li key={slug}>
              <Link href={`/studyroom/${slug}`}><i aria-hidden="true" /><span>{title}</span> {here(slug) > 0 ? `${here(slug)} here` : 'Go in'}</Link>
            </li>
          ))}
        </ul>
      </div>
      <Link href="/studyroom" className={styles.door} aria-label="Open study rooms"><ArrowRight size={18} aria-hidden="true" /></Link>
    </section>
  );
}
