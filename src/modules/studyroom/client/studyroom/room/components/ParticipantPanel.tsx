'use client';

import React, { useMemo } from 'react';
import type { RoomParticipantView } from '../../types';
import type { RoomCapabilities } from '@/src/modules/studyroom/shared/studyroom/contracts';
import ParticipantRow from './ParticipantRow';
import DemoDataNote from './DemoDataNote';
import styles from './ParticipantPanel.module.css';

export interface ParticipantPanelProps {
  participants: RoomParticipantView[];
  now: number;
  roomSlug?: string;
  canManageRoles?: boolean;
  canManageParticipants?: boolean;
  capabilities?: RoomCapabilities;
  roomRevision?: number;
  onNotify?: (text: string) => void;
  onRosterMutated?: () => void;
}

export function ParticipantPanel({
  participants,
  now,
  roomSlug,
  canManageRoles = false,
  canManageParticipants = false,
  capabilities,
  roomRevision,
  onNotify,
  onRosterMutated,
}: ParticipantPanelProps) {
  const sortedParticipants = useMemo(() => {
    return [...participants].sort((a, b) => {
      // 1. Current user first
      if (a.isCurrentUser) return -1;
      if (b.isCurrentUser) return 1;

      // 2. Host (admin) second
      if (a.isAdmin) return -1;
      if (b.isAdmin) return 1;

      // 3. Others ordered by joinedAt ascending (longest-present first)
      return a.joinedAt - b.joinedAt;
    });
  }, [participants]);

  const isAlone = participants.length === 1;

  return (
    <div className={styles.panel}>
      <ul className={styles.list} aria-label="Room participants">
        {sortedParticipants.map((participant) => (
          <ParticipantRow
            key={participant.userId}
            participant={participant}
            now={now}
            roomSlug={roomSlug}
            canManageRoles={canManageRoles}
            canManageParticipants={canManageParticipants}
            capabilities={capabilities}
            roomRevision={roomRevision}
            onNotify={onNotify}
            onRosterMutated={onRosterMutated}
          />
        ))}
      </ul>

      {isAlone && (
        <p className={styles.aloneNotice}>
          You&apos;re the only one here right now.
        </p>
      )}

      <DemoDataNote>
        Sample participants for preview. Live presence comes later.
      </DemoDataNote>
    </div>
  );
}

export default ParticipantPanel;
