'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Copy, RefreshCw } from 'lucide-react';
import { studyRoomRepository } from '@/src/client/repositories/studyRoomRepository';
import type { RoomInviteDTO } from '@/src/modules/studyroom/shared/studyroom/contracts';
import styles from './RoomInvitePanel.module.css';

export interface RoomInvitePanelProps {
  roomSlug: string;
}

/** Invite link for a PRIVATE room: copy it, or reset it so the old link stops working. Owner + moderators. */
export function RoomInvitePanel({ roomSlug }: RoomInvitePanelProps) {
  const [invite, setInvite] = useState<RoomInviteDTO | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);

  useEffect(() => {
    let cancelled = false;
    studyRoomRepository
      .getRoomInvite(roomSlug)
      .then((data) => { if (!cancelled) setInvite(data); })
      .catch((err: unknown) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load invite link'); });
    return () => { cancelled = true; };
  }, [roomSlug]);

  const fullUrl = invite && typeof window !== 'undefined' ? `${window.location.origin}${invite.path}` : invite?.path ?? '';

  const copy = useCallback(async () => {
    if (!fullUrl) return;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setStatus('Invite link copied.');
    } catch {
      setStatus('Copy failed. Select the link and copy it manually.');
    }
  }, [fullUrl]);

  const reset = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      setInvite(await studyRoomRepository.rotateRoomInvite(roomSlug));
      setStatus('New invite link created. The old link no longer works.');
      setConfirmingReset(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to reset invite link');
    } finally {
      setBusy(false);
    }
  }, [roomSlug]);

  return (
    <section className={styles.panel} aria-label="Invite link">
      <h3 className={styles.heading}>Invite link</h3>
      <p className={styles.hint}>
        This room is private. Only people with this link can join, and they can come back later without it.
      </p>

      {error && <p className={styles.error} role="alert">{error}</p>}

      {invite && (
        <>
          <div className={styles.linkRow}>
            <input className={styles.linkInput} readOnly value={fullUrl} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className={styles.button} onClick={() => void copy()}>
              <Copy size={14} aria-hidden="true" /> Copy
            </button>
          </div>

          {confirmingReset ? (
            <div className={styles.confirm}>
              <span>The old link will stop working. People already admitted keep access.</span>
              <button type="button" className={styles.dangerButton} onClick={() => void reset()} disabled={busy}>
                {busy ? 'Resetting…' : 'Reset link'}
              </button>
              <button type="button" className={styles.button} onClick={() => setConfirmingReset(false)} disabled={busy}>
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" className={styles.ghostButton} onClick={() => setConfirmingReset(true)}>
              <RefreshCw size={13} aria-hidden="true" /> Reset invite link
            </button>
          )}
        </>
      )}

      {status && <p className={styles.status} role="status">{status}</p>}
    </section>
  );
}

export default RoomInvitePanel;
