'use client';

import React, { useMemo } from 'react';
import { PencilLine } from 'lucide-react';
import type { RoomParticipantView } from '../../types';
import type { RoomCapabilities } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { PersonCard } from '@/src/modules/social/shared/people-ui/PersonCard';
import { ParticipantAvatar } from '../../components/ParticipantAvatar';
import { formatElapsed } from '../../utils/formatTime';
import ParticipantActionsMenu from './ParticipantActionsMenu';
import ui from '../../components/ui.module.css';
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
  /** Present for a helper who may stop helping. */
  onGiveUpRole?: () => void;
  /** A name opens the card of that person. */
  cards?: boolean;
}

function roleLabel({ role, isAdmin }: RoomParticipantView): string | null {
  if (role === 'OWNER') return 'Owner';
  if (role === 'MODERATOR') return 'Moderator';
  if (role === 'HOST' || (isAdmin && !role)) return 'Host';
  return null;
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
  onGiveUpRole,
  cards = false,
}: ParticipantPanelProps) {
  // You first, then whoever runs the room, then whoever has been here longest.
  const sorted = useMemo(
    () =>
      [...participants].sort(
        (a, b) =>
          Number(b.isCurrentUser) - Number(a.isCurrentUser) ||
          Number(b.isAdmin) - Number(a.isAdmin) ||
          a.joinedAt - b.joinedAt
      ),
    [participants]
  );

  return (
    <ul className={styles.list} aria-label="Room participants">
      {sorted.map((person) => {
        const name = person.displayName?.trim() || 'Guest';
        const role = roleLabel(person);
        const goal = person.publicGoal?.trim();
        return (
          <li key={person.userId} className={styles.person} data-testid={`participant-row-${person.userId}`}>
            <ParticipantAvatar name={name} src={person.avatarUrl} size={40} />
            <div className={styles.info}>
              <p className={styles.name}>
                {cards && !person.isCurrentUser
                  ? <PersonCard person={{ id: person.userId, name, username: null }} tap><button type="button" className={styles.who}>{name}</button></PersonCard>
                  : <span>{name}</span>}
                {person.isCurrentUser && <small>You</small>}
                {role && <small>{role}</small>}
              </p>
              <p className={styles.detail}>{goal ? <><PencilLine size={13} strokeWidth={2.2} aria-hidden="true" />{goal}</> : formatElapsed(now - person.joinedAt) === 'Just joined' ? 'Just came in' : `Here ${formatElapsed(now - person.joinedAt)}`}</p>
            </div>
            {person.isCurrentUser && onGiveUpRole && role && (
              <button type="button" className={ui.text} onClick={onGiveUpRole}>Stop being {role.toLowerCase()}</button>
            )}
            {canManageParticipants && roomSlug && !person.isCurrentUser && person.role !== 'OWNER' && (
              <ParticipantActionsMenu
                roomSlug={roomSlug}
                targetUserId={person.userId}
                targetName={name}
                targetRole={person.role}
                canManageRoles={canManageRoles}
                canManageParticipants={canManageParticipants}
                capabilities={capabilities}
                roomRevision={roomRevision}
                onActionSuccess={(message) => onNotify?.(message)}
                onActionError={(message) => onNotify?.(message)}
                onRosterMutated={onRosterMutated}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default ParticipantPanel;
