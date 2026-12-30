'use client';

import React, { type ReactNode } from 'react';
import Link from 'next/link';
import { Share, UserPlus } from 'lucide-react';
import type { RoomParticipantView, Viewer } from '../../types';
import ui from '../../components/ui.module.css';
import { hasShareSheet } from '../../utils/copyRoomLink';
import { BringFriends, type Bring } from './BringFriends';
import { ParticipantPanel } from './ParticipantPanel';
import { RoomBans } from './RoomBans';
import { Widget } from './Widget';
import styles from './PeopleWidget.module.css';

export interface PeopleWidgetProps {
  participants: RoomParticipantView[];
  viewer: Viewer;
  now: number;
  roomSlug: string;
  roomRevision?: number;
  onClose: () => void;
  /** Absent for private rooms: their plain link admits nobody. */
  onInvite?: () => void;
  invitePanel: ReactNode;
  /** Absent when a friend with the link would stand before a closed door, and for guests. */
  bring?: Bring;
  /** Guests look at nobody's card. */
  guest?: boolean;
  onNotify: (text: string) => void;
  onRosterMutated: () => void;
  /** Always-open rooms belong to nobody. */
  ownerless: boolean;
  onOwnRoom?: () => void;
  onGiveUpRole?: () => void;
}

export function PeopleWidget({ participants, viewer, now, roomSlug, roomRevision, onClose, onInvite, invitePanel, bring, guest, onNotify, onRosterMutated, ownerless, onOwnRoom, onGiveUpRole }: PeopleWidgetProps) {
  const can = viewer.capabilities;
  return (
    <Widget
      id="people" title={participants.length === 1 ? 'Just you so far' : `${participants.length} people here`} onClose={onClose}
      footer={onInvite && (
        <button type="button" className={styles.invite} onClick={onInvite}>
          {hasShareSheet() ? <><Share size={16} strokeWidth={1.9} aria-hidden="true" />Share the link</> : <><UserPlus size={16} strokeWidth={1.9} aria-hidden="true" />Copy invite link</>}
        </button>
      )}
    >
      <ParticipantPanel
        participants={participants} now={now} roomSlug={roomSlug} roomRevision={roomRevision} capabilities={can}
        canManageRoles={can?.canManageRoles} canManageParticipants={can?.canManageParticipants} onNotify={onNotify} onRosterMutated={onRosterMutated} onGiveUpRole={onGiveUpRole} cards={!guest}
      />
      {can?.canManageRoles && participants.length > 1 && (
        <p className={ui.note}>Hosts change the scene, the sound and the round. Moderators can also remove people. Open the dots next to a name to ask them.</p>
      )}
      {bring && <BringFriends bring={bring} here={participants.map(({ userId }) => userId)} onNotify={onNotify} />}
      {invitePanel}
      {can?.canManageParticipants && !ownerless && <RoomBans slug={roomSlug} />}
      {ownerless && (
        <p className={styles.own}>
          Nobody runs this room.
          {onOwnRoom ? <button type="button" onClick={onOwnRoom}>Start your own</button> : <Link href={`/auth?returnTo=${encodeURIComponent(`/studyroom/${roomSlug}`)}`}>Make an account</Link>}
        </p>
      )}
    </Widget>
  );
}
