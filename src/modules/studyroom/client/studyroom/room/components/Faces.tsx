'use client';

import React, { useEffect, useRef } from 'react';
import { play, SPRING } from '@undone/notes-board/feel';
import { hop } from '@/src/client/feel/bursts';
import { usePickUp } from '@/src/client/feel/usePickUp';
import { PersonCard } from '@/src/modules/social/shared/people-ui/PersonCard';
import { ParticipantAvatar } from '../../components/ParticipantAvatar';
import type { RoomParticipantView } from '../../types';
import styles from '../RoomStage.module.css';

/** Who is here, at the top. Whoever comes in drops in; a press makes them hop and opens the list of people, and they can be picked up. */
export function Faces({ people, cards, onOpen }: { people: RoomParticipantView[]; cards?: boolean; onOpen: () => void }) {
  const box = useRef<HTMLSpanElement>(null);
  const known = useRef<Set<string> | null>(null);
  const pick = usePickUp();
  const ids = people.map(({ userId }) => userId).join();
  useEffect(() => {
    const before = known.current;
    known.current = new Set(ids.split(','));
    if (!before) return;
    box.current?.querySelectorAll<HTMLElement>('[data-face]').forEach((face) => {
      if (before.has(face.dataset.face!)) return;
      play(face, [{ translate: '0 -64px', opacity: 0, scale: '0.9 1.1' }, { translate: '0 0', opacity: 1, scale: '1.2 0.8', offset: 0.6 }, { translate: '0 -7px', scale: '1', offset: 0.8 }, { translate: '0 0', scale: '1' }], 620, SPRING);
    });
  }, [ids]);
  return (
    <span ref={box} className={styles.faces} aria-hidden="true">
      {people.slice(0, 4).map((one) => (
        <span key={one.userId} data-face={one.userId} onPointerDown={pick} onClick={(event) => { hop(event.currentTarget); onOpen(); }}>
          {cards && !one.isCurrentUser
            ? <PersonCard person={{ id: one.userId, name: one.displayName, username: null }}><ParticipantAvatar name={one.displayName} src={one.avatarUrl} size={24} /></PersonCard>
            : <ParticipantAvatar name={one.displayName} src={one.avatarUrl} size={24} />}
        </span>
      ))}
    </span>
  );
}
