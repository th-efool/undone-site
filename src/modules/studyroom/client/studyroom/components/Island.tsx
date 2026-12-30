'use client';

import React, { useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { roundAt, type OpenRoom, type OpenRoomNow, type Round } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import { noDrag, tug } from '../utils/tug';
import { ParticipantAvatar } from './ParticipantAvatar';
import styles from './Island.module.css';

/** The size of each drawing, and where the empty clock face sits in it: centre x, centre y and width, in percent. */
const ART: Record<string, { w: number; h: number; clock: [number, number, number] }> = {
  'lake-lodge': { w: 897, h: 926, clock: [49.8, 22.4, 11.8] },
  harbour: { w: 702, h: 976, clock: [42.6, 22.7, 14.1] },
  'rainy-town': { w: 632, h: 1010, clock: [49.7, 32.4, 13.1] },
  'snow-cabin': { w: 691, h: 974, clock: [49.9, 28.9, 15.4] },
  'night-shift': { w: 545, h: 1002, clock: [50.1, 34.3, 21.2] },
};
const HOUR = 3_600_000;

const at = (turn: number, r: number) => `${(50 + r * Math.sin(turn * 2 * Math.PI)).toFixed(2)} ${(50 - r * Math.cos(turn * 2 * Math.PI)).toFixed(2)}`;

/** The clock on the building: the real time, with a slice from now to the end of the round. */
function RoundClock({ round, now }: { round: Round; now: number }) {
  const time = new Date(now);
  const minute = (time.getMinutes() + time.getSeconds() / 60) / 60;
  const left = Math.min(0.999, (round.endsAt - now) / HOUR);
  return (
    <svg viewBox="0 0 100 100" className={styles.clock} data-phase={round.phase} aria-hidden="true">
      <path className={styles.slice} d={`M50 50L${at(minute, 47)}A47 47 0 ${left > 0.5 ? 1 : 0} 1 ${at(minute + left, 47)}Z`} />
      {[0, 0.25, 0.5, 0.75].map((turn) => <path key={turn} className={styles.tick} d={`M${at(turn, 38)}L${at(turn, 45)}`} />)}
      <path className={styles.hour} d={`M50 50L${at((time.getHours() + minute) / 12, 23)}`} />
      <path className={styles.minute} d={`M50 50L${at(minute, 38)}`} />
      <circle cx="50" cy="50" r="5" />
    </svg>
  );
}

/** A room that is always running, drawn as a place of its own. The whole island walks in. */
export function Island({ room, people, now }: { room: OpenRoom; people?: OpenRoomNow; now: number }) {
  // The hands follow the clock of whoever looks, which the server cannot know, and need the face behind them.
  const [drawn, setDrawn] = useState(false);
  const place = useRef<HTMLSpanElement>(null);
  const { w, h, clock: [x, y, size] } = ART[room.slug];
  const round = roundAt(room, now);
  const minutes = Math.max(1, Math.ceil((round.endsAt - now) / 60_000));
  const inside = people?.here ?? 0;
  return (
    <Link href={`/studyroom/${room.slug}`} prefetch={false} onPointerDown={(event) => tug(event, place.current)} onDragStart={noDrag} className={styles.island} style={{ '--w': w / h } as React.CSSProperties} data-lit={inside > 0 || undefined} data-testid={`open-room-${room.slug}`}>
      <span ref={place} className={styles.art}>
        <Image src={`/images/studyrooms/islands/${room.slug}.webp`} alt="" width={w} height={h} priority sizes="(max-width: 768px) 56vw, 380px" onLoad={() => setDrawn(true)} />
        {drawn && <span className={styles.face} style={{ left: `${x}%`, top: `${y}%`, width: `${size}%` }}><RoundClock round={round} now={now} /></span>}
      </span>
      <span className={styles.text}>
        <strong>{room.title}</strong>
        <span suppressHydrationWarning>{round.phase === 'focus' ? `Break in ${minutes} min` : `Starts again in ${minutes} min`}</span>
        <small>{room.focusMinutes} min on, {room.breakMinutes} off</small>
        {inside > 0 && (
          <span className={styles.people}>
            <span className={styles.faces} aria-hidden="true">{people!.faces.slice(0, 3).map((one) => <ParticipantAvatar key={one.id} name={one.name} src={one.image} size={28} />)}</span>
            {inside} here
          </span>
        )}
      </span>
    </Link>
  );
}
