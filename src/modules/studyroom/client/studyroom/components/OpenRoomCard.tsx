'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { roundAt, type OpenRoom, type OpenRoomNow } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import { getBackground } from '../data/backgroundCatalog';
import { formatClock } from '../utils/formatTime';
import { ParticipantAvatar } from './ParticipantAvatar';
import styles from './OpenRoomCard.module.css';

/** A room that is always running: the scene, where its round is right now, and who is in. The whole card walks in. */
export function OpenRoomCard({ room, people, now, large = false }: { room: OpenRoom; people?: OpenRoomNow; now: number; large?: boolean }) {
  const round = roundAt(room, now);
  const faces = people?.faces ?? [];
  const here = people?.here ?? 0;
  return (
    <Link href={`/studyroom/${room.slug}`} prefetch={false} className={styles.card} data-large={large || undefined} data-testid={`open-room-${room.slug}`}>
      <Image src={getBackground(room.sceneId).image!} alt="" fill priority={large} sizes={large ? '(max-width: 768px) 100vw, 600px' : '(max-width: 768px) 100vw, 400px'} />
      <span className={styles.round} data-phase={round.phase} suppressHydrationWarning>
        {round.phase === 'focus' ? 'Focus' : 'Break'} <b suppressHydrationWarning>{formatClock(Math.ceil((round.endsAt - now) / 1000))}</b>
      </span>
      <span className={styles.text}>
        <strong>{room.title}</strong>
        <span>{room.line}, {room.focusMinutes}/{room.breakMinutes}</span>
      </span>
      <span className={styles.enter}>
        {faces.length > 0 && <span className={styles.faces} aria-hidden="true">{faces.slice(0, 3).map((one) => <ParticipantAvatar key={one.id} name={one.name} src={one.image} size={28} />)}</span>}
        <span>{here > 0 ? `${here} here` : 'Go in'}</span>
      </span>
    </Link>
  );
}
