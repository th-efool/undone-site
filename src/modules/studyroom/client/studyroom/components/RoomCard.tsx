'use client';

import React, { useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import type { StudyRoomCardDTO } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { noDrag, tug } from '../utils/tug';
import { getBackground } from '../data/backgroundCatalog';
import styles from './RoomCard.module.css';

/** More seats than this are only a number. */
const SEATS = 10;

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
  const pane = useRef<HTMLElement>(null);
  const [imageFailed, setImageFailed] = useState(false);

  const background = getBackground(room.visualPresetId || 'lake-lodge');
  const image = background.image;
  const ownerName = room.owner?.name || room.owner?.username || null;
  const isLive = room.status === 'OPEN' && room.onlineCount > 0;
  const note = roomNote(room);

  return (
    <article ref={pane} onPointerDown={(event) => { if (event.pointerType === 'mouse') tug(event, pane.current); }} onDragStart={noDrag} className={styles.card} data-lit={isLive || undefined} data-testid={`room-card-${room.slug}`}>
      <div className={styles.art} style={{ background: background.gradient }}>
        {image && !imageFailed && <Image src={image} alt="" fill unoptimized sizes="104px" onError={() => setImageFailed(true)} />}
      </div>
      {note && <span className={styles.note}>{note}</span>}
      <div className={styles.text}>
        <h3 className={styles.title}>
          <Link href={`/studyroom/${room.slug}`} prefetch={false} className={styles.link}>{room.title}</Link>
        </h3>
        {ownerName && <span className={styles.owner}>{ownerName}</span>}
        {room.scopeKind === 'COHORT' && <span className={styles.owner}>{room.cohortTitle || 'Cohort'}</span>}
        <div className={styles.seats}>
          {room.capacity <= SEATS && <span className={styles.dots} aria-hidden="true">{Array.from({ length: room.capacity }, (_, seat) => <i key={seat} data-taken={(isLive && seat < room.onlineCount) || undefined} />)}</span>}
          <span className={styles.seatText}>{isLive ? `${room.onlineCount} of ${room.capacity} here` : 'Nobody in yet'}</span>
        </div>
        {room.tags && room.tags.length > 0 && (
          <div className={styles.tags} aria-hidden="true">
            {room.tags.slice(0, 2).map((tag) => (
              <span key={tag} className={styles.tag}>{tag}</span>
            ))}
          </div>
        )}
      </div>
    </article>
  );
});

export default RoomCard;
