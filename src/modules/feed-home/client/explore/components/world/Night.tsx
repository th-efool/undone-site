/* eslint-disable @next/next/no-img-element */
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import type { StudyRoomCardDTO } from '@/src/modules/studyroom/shared/studyroom/contracts';
import type { MapCohort } from '../../lib/catalog';
import { CohortTile } from './CohortTile';
import { TornEdge, seeded } from './TornEdge';
import styles from './Night.module.css';

const random = seeded(11);
const STARS = Array.from({ length: 90 }, () => [
  Math.round(random() * 1440), Math.round(random() * 560 + 40), +(random() * 1.5 + 0.6).toFixed(1), +(random() * 0.5 + 0.3).toFixed(2),
]);
const CONSTELLATIONS = ['M90 110L170 80L240 130L330 105L390 170', 'M560 520L640 470L700 530L790 500', 'M1230 120L1290 190L1370 170L1400 260', 'M660 70L730 120L700 190'];

async function fetchRooms(): Promise<StudyRoomCardDTO[]> {
  const response = await fetch('/api/studyroom?format=v2&tab=discover&limit=4');
  if (!response.ok) throw new Error('Could not load study rooms');
  return ((await response.json()) as { rooms?: StudyRoomCardDTO[] }).rooms ?? [];
}

function Rooms() {
  const { data: rooms = [], isSuccess } = useQuery({ queryKey: ['explore', 'rooms'], queryFn: fetchRooms, staleTime: 60_000, refetchOnWindowFocus: false, retry: false, meta: { silent: true } });
  return (
    <div className={styles.rooms}>
      <h3>Still up?{rooms.length > 0 && <em> So are they.</em>}</h3>
      {rooms.length > 0 ? (
        <ul>
          {rooms.map((room) => (
            <li key={room.id}>
              <Link href={`/studyroom/${room.slug}`} prefetch={false}>
                <span className={styles.pane}><img src={room.thumbnail} alt="" loading="lazy" /></span>
                <strong>{room.title}</strong>
                <small>{room.onlineCount > 0 ? `${room.onlineCount} inside now` : 'quiet right now'}</small>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>{isSuccess ? 'No study rooms are open right now.' : 'Study with other people, live.'} <Link href="/studyroom">Go to study rooms</Link></p>
      )}
    </div>
  );
}

export function Night({ cohorts }: { cohorts: MapCohort[] }) {
  const [draw, setDraw] = useState<{ cohort: MapCohort; turn: number } | null>(null);
  const pull = () => {
    const pool = cohorts.length > 1 ? cohorts.filter((cohort) => cohort.id !== draw?.cohort.id) : cohorts;
    setDraw({ cohort: pool[Math.floor(Math.random() * pool.length)], turn: (draw?.turn ?? 0) + 1 });
  };

  return (
    <section className={styles.night} aria-labelledby="lucky-heading">
      <TornEdge side="top" seed={3} />
      <svg className={styles.sky} viewBox="0 0 1440 640" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {STARS.map(([x, y, r, o], i) => <circle key={i} cx={x} cy={y} r={r} opacity={o} />)}
        {CONSTELLATIONS.map((d) => <path key={d} d={d} />)}
      </svg>
      <div className={styles.lucky}>
        <div className={styles.copy}>
          <h2 id="lucky-heading">Feeling <em>lucky?</em></h2>
          <button type="button" onClick={pull} disabled={!cohorts.length}>{draw ? 'Go again' : 'Surprise me'}</button>
        </div>
        <div className={styles.prize} aria-live="polite">
          {draw && (
            <div key={draw.turn} className={styles.won}><CohortTile cohort={draw.cohort} /></div>
          )}
        </div>
        <img key={draw?.turn ?? 0} className={styles.machine} data-shake={draw ? '' : undefined} src="/images/explore/world/gacha.webp" alt="Capsule machine full of tiny worlds" loading="lazy" />
      </div>
      <Rooms />
      <TornEdge side="bottom" seed={5} />
    </section>
  );
}
