'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import type { StudyRoomCardDTO } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { getBackground } from '../data/backgroundCatalog';
import styles from './RoomCard.module.css';

export interface RoomCardProps {
  room: StudyRoomCardDTO;
}

export function isRoomFull(room: StudyRoomCardDTO): boolean {
  return room.onlineCount >= room.capacity;
}

/** The single word that matters about a room you cannot simply walk into. */
function roomNote(room: StudyRoomCardDTO): string | null {
  if (room.status === 'DRAFT') return 'Draft';
  if (room.status === 'CLOSED') return 'Closed';
  if (room.status === 'ARCHIVED') return 'Archived';
  if (room.listing === 'PRIVATE') return 'Private';
  if (isRoomFull(room)) return 'Full';
  if (room.listing === 'UNLISTED') return 'Link only';
  return null;
}

export const RoomCard = React.memo(function RoomCard({ room }: RoomCardProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const background = getBackground(room.visualPresetId || 'lake-lodge');
  const image = background.image;
  const ownerName = room.owner?.name || room.owner?.username || null;
  const isLive = room.status === 'OPEN' && room.onlineCount > 0;
  const note = roomNote(room);

  const presence = (
    <span className={`${styles.presence} ${isLive ? styles.live : ''}`}>
      {isLive ? `${room.onlineCount} of ${room.capacity} here` : 'Nobody in yet'}
    </span>
  );

  return (
    <article
      className={styles.card}
      data-testid={`room-card-${room.slug}`}
    >
      <div className={styles.art} style={{ background: background.gradient }}>
        {image && !imageFailed && (
          <Image
            src={image}
            alt=""
            fill
            sizes="(max-width: 768px) 200px, 400px"
            onError={() => setImageFailed(true)}
          />
        )}
        {note && <span className={styles.note}>{note}</span>}
      </div>

      <div className={styles.text}>
        <h2 className={styles.title}>
          <Link href={`/studyroom/${room.slug}`} prefetch={false} className={styles.link}>
            {room.title}
          </Link>
        </h2>
        <div className={styles.meta}>
          {presence}
          {ownerName && (
            <span className={styles.owner}>
              <span>{ownerName}</span>
            </span>
          )}
          {room.scopeKind === 'COHORT' && <span className={styles.owner}>{room.cohortTitle || 'Cohort'}</span>}
        </div>
      </div>
    </article>
  );
});

export default RoomCard;
