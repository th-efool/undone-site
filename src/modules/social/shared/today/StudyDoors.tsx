'use client';

import Image from 'next/image';
import Link from 'next/link';
import { OPEN_ROOMS } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import { useOpenRooms } from '@/src/modules/studyroom/shared/studyroom/useOpenRooms';
import { Face } from '../face/Face';
import styles from './StudyDoors.module.css';

/** The study rooms that are always open, with who is in them. A tap walks in. `onPick`: in a chat, where the others hear about it first. */
export function StudyDoors({ onPick, busy }: { onPick?: (room: (typeof OPEN_ROOMS)[number]) => void; busy?: boolean }) {
  const now = useOpenRooms();
  return (
    <ul className={styles.doors} data-list={onPick ? true : undefined}>
      {OPEN_ROOMS.map((room) => {
        const { here = 0, faces = [] } = now.find(({ slug }) => slug === room.slug) ?? {};
        const inside = (
          <>
            <Image src={`/images/studyrooms/scenes/${room.sceneId}.webp`} alt="" fill sizes="(max-width: 700px) 60vw, 300px" />
            <span className={styles.words}><b>{room.title}</b><small>{here > 0 ? `${here} studying` : `${room.focusMinutes} min rounds`}</small></span>
            {faces.length > 0 && <span className={styles.faces} aria-hidden="true">{faces.slice(0, 3).map((one) => <Face key={one.id} person={one} className={styles.face} />)}</span>}
          </>
        );
        return (
          <li key={room.slug}>
            {onPick ? <button type="button" disabled={busy} onClick={() => onPick(room)}>{inside}</button> : <Link href={`/studyroom/${room.slug}`} prefetch={false}>{inside}</Link>}
          </li>
        );
      })}
    </ul>
  );
}

/** On the front page: the same doors under their own name. */
export function StudyRooms() {
  return (
    <section className={styles.rooms} aria-labelledby="study-rooms">
      <header><h2 id="study-rooms">Study rooms</h2><p>Always open. Ten minutes in one puts you in the photo.</p><Link href="/studyroom">All rooms</Link></header>
      <StudyDoors />
    </section>
  );
}
