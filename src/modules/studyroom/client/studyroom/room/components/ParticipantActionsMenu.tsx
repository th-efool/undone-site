'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Ellipsis } from 'lucide-react';
import type { RoomCapabilities, RoomRole } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { outranks } from '@/src/modules/studyroom/shared/studyroom/permissions';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import styles from './ParticipantPanel.module.css';

export interface ParticipantActionsMenuProps {
  roomSlug: string;
  targetUserId: string;
  targetName: string;
  targetRole?: RoomRole;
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
  const [asking, setAsking] = useState<'remove' | 'ban' | null>(null);
  const [loadingAction, setLoadingAction] = useState<ActionKey | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const actor = viewerRankRole(capabilities, canManageRoles, canManageParticipants);
  const canAssignHost = capabilities?.canAssignHost ?? (canManageRoles || canManageParticipants);
  const canAssignModerator = capabilities?.canAssignModerator ?? canManageRoles;
  const canModerate = (capabilities?.canManageParticipants ?? canManageParticipants) && outranks(actor, targetRole);
  const isHost = targetRole === 'HOST';
  const isModerator = targetRole === 'MODERATOR';
  // Somebody who helps already changes role at once, everybody else has to say yes first.
  const helps = isHost || isModerator;
  const given = (role: string) => (helps ? `${targetName} is a ${role} now` : `Asked ${targetName} to be a ${role}. They need to say yes.`);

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
      isHost ? `${targetName} is no longer a host` : given('host'),
      'Action failed'
    );

  const toggleModerator = () =>
    run(
      'moderator',
      () => (isModerator
        ? send(controllerUrl, 'DELETE', undefined, 'Failed to revoke moderator role')
        : send(controllerUrl, 'PUT', { role: 'MODERATOR' }, 'Failed to assign moderator role')),
      isModerator ? `${targetName} is no longer a moderator` : given('moderator'),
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
    <div className={styles.actions} ref={menuRef}>
      <button
        type="button"
        className={styles.trigger}
        aria-label={`Moderation actions for ${targetName}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <Ellipsis size={20} strokeWidth={1.6} aria-hidden="true" />
      </button>

      {isOpen && (
        <div className={styles.menu} role="menu" aria-label={`Actions for ${targetName}`}>
          {show.host && (
            <button type="button" role="menuitem" onClick={() => void toggleHost()} disabled={busy}>
              {isHost ? 'Take back host' : helps ? 'Make host' : 'Ask to be host'}
            </button>
          )}

          {show.moderator && (
            <button type="button" role="menuitem" onClick={() => void toggleModerator()} disabled={busy}>
              {isModerator ? 'Take back moderator' : helps ? 'Make moderator' : 'Ask to be moderator'}
            </button>
          )}

          {show.transfer && (
            <button type="button" role="menuitem" onClick={() => void offerOwnership()} disabled={busy}>
              Hand over the room
            </button>
          )}

          {show.remove && (
            <button type="button" role="menuitem" className={styles.danger} onClick={() => { setIsOpen(false); setAsking('remove'); }} disabled={busy}>
              Remove
            </button>
          )}

          {show.ban && (
            <button type="button" role="menuitem" className={styles.danger} onClick={() => { setIsOpen(false); setAsking('ban'); }} disabled={busy}>
              Ban
            </button>
          )}
        </div>
      )}

      {asking === 'remove' && (
        <ConfirmDialog
          title={`Remove ${targetName}?`} text="They leave the room now and can try to come back after a while." action="Remove" danger
          onConfirm={() => void removeUser()} onClose={() => setAsking(null)}
        />
      )}
      {asking === 'ban' && (
        <ConfirmDialog
          title={`Ban ${targetName}?`} text="They leave the room now and cannot come back until the ban is lifted." action="Ban" danger
          onConfirm={() => void banUser()} onClose={() => setAsking(null)}
        />
      )}
    </div>
  );
}

export default ParticipantActionsMenu;
