'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { MoreVertical, ShieldAlert, UserMinus, Crown, ShieldX, Shield, KeyRound } from 'lucide-react';
import type { RoomCapabilities, RoomRole } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { outranks } from '@/src/modules/studyroom/shared/studyroom/permissions';
import styles from './ParticipantActionsMenu.module.css';

export interface ParticipantActionsMenuProps {
  roomSlug: string;
  targetUserId: string;
  targetName: string;
  targetRole?: RoomRole;
  viewerRole?: RoomRole;
  /** Server-computed capabilities for the viewer (preferred over the legacy flags below). */
  capabilities?: RoomCapabilities;
  /** Room revision, required to offer an ownership transfer. */
  roomRevision?: number;
  canManageRoles?: boolean;
  canManageParticipants: boolean;
  onActionSuccess?: (message: string) => void;
  onActionError?: (error: string) => void;
  onRosterMutated?: () => void;
}

type ActionKey = 'host' | 'moderator' | 'transfer' | 'remove' | 'ban';

/** Viewer rank as implied by server capabilities (owner > moderator > everyone else). */
function viewerRankRole(capabilities: RoomCapabilities | undefined, canManageRoles: boolean, canManageParticipants: boolean): RoomRole {
  if (capabilities?.canEditRoom || canManageRoles) return 'OWNER';
  if (capabilities?.canManageParticipants ?? canManageParticipants) return 'MODERATOR';
  return 'PARTICIPANT';
}

async function send(url: string, method: string, body: unknown, fallback: string): Promise<void> {
  const res = await fetch(url, {
    method,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || fallback);
}

export function ParticipantActionsMenu({
  roomSlug,
  targetUserId,
  targetName,
  targetRole = 'PARTICIPANT',
  capabilities,
  roomRevision,
  canManageRoles = false,
  canManageParticipants,
  onActionSuccess,
  onActionError,
  onRosterMutated,
}: ParticipantActionsMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [loadingAction, setLoadingAction] = useState<ActionKey | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const actor = viewerRankRole(capabilities, canManageRoles, canManageParticipants);
  const canAssignHost = capabilities?.canAssignHost ?? (canManageRoles || canManageParticipants);
  const canAssignModerator = capabilities?.canAssignModerator ?? canManageRoles;
  const canModerate = (capabilities?.canManageParticipants ?? canManageParticipants) && outranks(actor, targetRole);
  const isHost = targetRole === 'HOST';
  const isModerator = targetRole === 'MODERATOR';

  const show = {
    // Changing a moderator (in either direction) is owner-only; hosts are managed by owner + moderators.
    host: canAssignHost && outranks(actor, targetRole) && (!isModerator || canAssignModerator),
    moderator: canAssignModerator && outranks(actor, targetRole),
    transfer: Boolean(capabilities?.canTransferOwnership) && typeof roomRevision === 'number',
    remove: canModerate,
    ban: canModerate,
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setIsOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const run = useCallback(
    async (key: ActionKey, action: () => Promise<void>, success: string, fallback: string) => {
      setLoadingAction(key);
      try {
        await action();
        onActionSuccess?.(success);
        onRosterMutated?.();
      } catch (err: unknown) {
        onActionError?.(err instanceof Error ? err.message : fallback);
      } finally {
        setLoadingAction(null);
        setIsOpen(false);
      }
    },
    [onActionSuccess, onActionError, onRosterMutated]
  );

  const base = `/api/studyroom/${encodeURIComponent(roomSlug)}`;
  const controllerUrl = `${base}/controllers/${encodeURIComponent(targetUserId)}`;

  const toggleHost = () =>
    run(
      'host',
      () => (isHost
        ? send(controllerUrl, 'DELETE', undefined, 'Failed to revoke host role')
        : send(controllerUrl, 'PUT', { role: 'HOST' }, 'Failed to assign host role')),
      isHost ? `Revoked Host role from ${targetName}` : `Promoted ${targetName} to Host`,
      'Action failed'
    );

  const toggleModerator = () =>
    run(
      'moderator',
      () => (isModerator
        ? send(controllerUrl, 'DELETE', undefined, 'Failed to revoke moderator role')
        : send(controllerUrl, 'PUT', { role: 'MODERATOR' }, 'Failed to assign moderator role')),
      isModerator ? `Revoked Moderator role from ${targetName}` : `Made ${targetName} a Moderator`,
      'Action failed'
    );

  const offerOwnership = () =>
    run(
      'transfer',
      () => send(`${base}/ownership-transfers`, 'POST', { recipientUserId: targetUserId, expectedRevision: roomRevision }, 'Failed to offer ownership'),
      `Offered room ownership to ${targetName}. They need to accept it.`,
      'Failed to offer ownership'
    );

  const removeUser = () =>
    run(
      'remove',
      () => send(`${base}/participants/${encodeURIComponent(targetUserId)}/remove`, 'POST', { reason: 'Removed by room manager' }, 'Failed to remove participant'),
      `Removed ${targetName} from the room`,
      'Failed to remove user'
    );

  const banUser = () =>
    run(
      'ban',
      () => send(`${base}/restrictions`, 'POST', { userId: targetUserId, action: 'BAN', reason: 'Banned by room manager' }, 'Failed to ban participant'),
      `Banned ${targetName} from the room`,
      'Failed to ban user'
    );

  if (targetRole === 'OWNER' || !Object.values(show).some(Boolean)) {
    return null;
  }

  const busy = Boolean(loadingAction);

  return (
    <div className={styles.menuContainer} ref={menuRef}>
      <button
        type="button"
        className={styles.triggerBtn}
        aria-label={`Moderation actions for ${targetName}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <MoreVertical size={14} />
      </button>

      {isOpen && (
        <div
          className={styles.dropdown}
          role="menu"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsOpen(false);
          }}
        >
          <p className={styles.menuTitle} aria-hidden="true">{targetName}</p>
          {show.host && (
            <button type="button" role="menuitem" className={styles.menuItem} onClick={() => void toggleHost()} disabled={busy}>
              {isHost ? <ShieldX size={13} aria-hidden="true" /> : <Crown size={13} aria-hidden="true" />}
              <span>{isHost ? 'Revoke Host' : 'Make Host'}</span>
            </button>
          )}

          {show.moderator && (
            <button type="button" role="menuitem" className={styles.menuItem} onClick={() => void toggleModerator()} disabled={busy}>
              {isModerator ? <ShieldX size={13} aria-hidden="true" /> : <Shield size={13} aria-hidden="true" />}
              <span>{isModerator ? 'Revoke Moderator' : 'Make Moderator'}</span>
            </button>
          )}

          {show.transfer && (
            <button type="button" role="menuitem" className={styles.menuItem} onClick={() => void offerOwnership()} disabled={busy}>
              <KeyRound size={13} aria-hidden="true" />
              <span>Offer ownership</span>
            </button>
          )}

          {show.remove && (
            <button type="button" role="menuitem" className={`${styles.menuItem} ${styles.dangerItem}`} onClick={() => void removeUser()} disabled={busy}>
              <UserMinus size={13} aria-hidden="true" />
              <span>Remove (Kick)</span>
            </button>
          )}

          {show.ban && (
            <button type="button" role="menuitem" className={`${styles.menuItem} ${styles.dangerItem}`} onClick={() => void banUser()} disabled={busy}>
              <ShieldAlert size={13} aria-hidden="true" />
              <span>Ban User</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default ParticipantActionsMenu;
