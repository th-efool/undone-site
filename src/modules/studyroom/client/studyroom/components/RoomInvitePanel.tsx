'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { studyRoomRepository } from '@/src/client/repositories/studyRoomRepository';
import type { RoomInviteDTO } from '@/src/modules/studyroom/shared/studyroom/contracts';
import ui from './ui.module.css';

export interface RoomInvitePanelProps {
  roomSlug: string;
  onReset?: () => void;
}

/** Link of a private or link-only room: copy it, or reset it so the old link stops working. Owner + moderators. */
export function RoomInvitePanel({ roomSlug, onReset }: RoomInvitePanelProps) {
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
      onReset?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to reset invite link');
    } finally {
      setBusy(false);
    }
  }, [roomSlug, onReset]);

  return (
    <section className={ui.section} aria-label="Invite link">
      <h3 className={ui.heading}>Invite link</h3>

      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}

      {invite && (
        <>
          <div className={ui.inline}>
            <input
              className={ui.input}
              readOnly
              value={fullUrl}
              aria-label="Invite link"
              onFocus={(e) => e.currentTarget.select()}
            />
            <button type="button" className={ui.primary} onClick={() => void copy()}>
              Copy
            </button>
          </div>

          {confirmingReset ? (
            <>
              <p className={ui.note}>{invite.inviteCode ? 'The old link will stop working. People who already joined keep access, and whoever you removed can use the new one.' : 'The old link will stop working. People inside can stay.'}</p>
              <div className={ui.inline}>
                <button type="button" className={ui.danger} onClick={() => void reset()} disabled={busy}>
                  {busy ? 'Resetting' : 'Reset link'}
                </button>
                <button type="button" className={ui.secondary} onClick={() => setConfirmingReset(false)} disabled={busy}>
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <button type="button" className={ui.text} onClick={() => setConfirmingReset(true)}>
              Reset invite link
            </button>
          )}
        </>
      )}

      {status && (
        <p className={ui.note} role="status">
          {status}
        </p>
      )}
    </section>
  );
}

export default RoomInvitePanel;
