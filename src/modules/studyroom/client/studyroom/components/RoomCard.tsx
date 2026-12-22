'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import type { StudyRoomCardDTO } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { getBackground } from '../data/backgroundCatalog';
import { ParticipantAvatar } from './ParticipantAvatar';
import styles from './RoomCard.module.css';

export interface RoomCardProps {
  room: StudyRoomCardDTO;
  /** The one room worth joining now: full-width, with its own join button. */
  featured?: boolean;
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

export const RoomCard = React.memo(function RoomCard({ room, featured = false }: RoomCardProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const background = getBackground(room.visualPresetId || 'library');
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
      className={`${styles.card} ${featured ? styles.featured : ''}`}
      data-testid={`room-card-${room.slug}`}
    >
      <div className={styles.art} style={{ background: background.gradient }}>
        {image && !imageFailed && (
          <Image
            src={image}
            alt=""
            fill
            priority={featured}
            sizes={featured ? '(max-width: 768px) 100vw, 1120px' : '(max-width: 768px) 200px, 400px'}
            onError={() => setImageFailed(true)}
          />
        )}
        {note && <span className={styles.note}>{note}</span>}
      </div>

      <div className={styles.text}>
        {featured && presence}
        <h2 className={styles.title}>
          <Link href={`/studyroom/${room.slug}`} prefetch={false} className={styles.link}>
            {room.title}
          </Link>
        </h2>
        {featured && room.description && <p className={styles.description}>{room.description}</p>}
        <div className={styles.meta}>
          {!featured && presence}
          {ownerName && (
            <span className={styles.owner}>
              {featured && <ParticipantAvatar name={ownerName} src={room.owner.image} size={24} />}
              <span>{featured ? `Hosted by ${ownerName}` : ownerName}</span>
            </span>
          )}
          {room.scopeKind === 'COHORT' && <span className={styles.owner}>{room.cohortTitle || 'Cohort'}</span>}
        </div>
      </div>

      {/* The whole card is the link; this only says so. */}
      {featured && (
        <span className={styles.join} aria-hidden="true">
          Join
        </span>
      )}
    </article>
  );
});

export default RoomCard;
