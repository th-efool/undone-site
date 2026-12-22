'use client';

import React, { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { SheetHandle } from '../../mobile/Sheet';
import sheet from '../../mobile/Sheet.module.css';
import styles from './LeaveRoomDialog.module.css';

export interface OwnerHandoverCandidate {
  userId: string;
  name: string;
  role?: string;
}

export interface OwnerHandoverOptions {
  candidates: OwnerHandoverCandidate[];
  /** successorUserId null = let the server pick (moderator, then host, then longest here). */
  onHandOverAndLeave: (successorUserId: string | null) => Promise<void>;
}

export interface LeaveRoomDialogProps {
  open: boolean;
  onStay: () => void;
  onLeave: () => void;
  onLeaveAll?: () => void;
  /** Present when the viewer is the room owner: offers handing the room over before leaving. */
  ownerHandover?: OwnerHandoverOptions;
}

export function LeaveRoomDialog({ open, onStay, onLeave, onLeaveAll, ownerHandover }: LeaveRoomDialogProps) {
  const [successor, setSuccessor] = useState<string>('');
  const [handingOver, setHandingOver] = useState(false);
  const [handoverError, setHandoverError] = useState<string | null>(null);

  const handOver = async () => {
    if (!ownerHandover) return;
    setHandingOver(true);
    setHandoverError(null);
    try {
      await ownerHandover.onHandOverAndLeave(successor || null);
    } catch (err: unknown) {
      setHandoverError(err instanceof Error ? err.message : 'Could not hand over the room');
    } finally {
      setHandingOver(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={(isOpen) => { if (!isOpen) onStay(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content
          className={`${styles.content} ${sheet.panel}`}
          onOpenAutoFocus={(event) => {
            // Default focus on Stay button
            event.preventDefault();
            const stayBtn = document.getElementById('leave-dialog-stay-btn');
            stayBtn?.focus();
          }}
        >
          <SheetHandle onClose={onStay} />
          <Dialog.Title className={styles.title}>
            Leave this room?
          </Dialog.Title>
          <Dialog.Description className={styles.description}>
            Your timer, tasks and goal live only in this session and will be cleared.
            {ownerHandover && ' You own this room: leaving keeps you as owner unless you hand it over.'}
          </Dialog.Description>

          {ownerHandover && (
            <div className={styles.handover}>
              <label className={styles.handoverLabel} htmlFor="leave-dialog-successor">
                New owner
              </label>
              <select
                id="leave-dialog-successor"
                className={styles.handoverSelect}
                value={successor}
                onChange={(e) => setSuccessor(e.target.value)}
                disabled={handingOver}
              >
                <option value="">Pick automatically (moderator, host, then longest here)</option>
                {ownerHandover.candidates.map((c) => (
                  <option key={c.userId} value={c.userId}>
                    {c.name}{c.role && c.role !== 'PARTICIPANT' ? ` (${c.role.toLowerCase()})` : ''}
                  </option>
                ))}
              </select>
              {handoverError && (
                <p className={styles.handoverError} role="alert">{handoverError}</p>
              )}
            </div>
          )}

          <div className={styles.actions}>
            <button
              id="leave-dialog-stay-btn"
              type="button"
              onClick={onStay}
              className={styles.stayBtn}
            >
              Stay
            </button>
            <button
              type="button"
              onClick={onLeave}
              className={styles.leaveBtn}
            >
              {ownerHandover ? 'Leave (stay owner)' : 'Leave room'}
            </button>
            {ownerHandover && (
              <button
                type="button"
                onClick={() => void handOver()}
                className={styles.leaveBtn}
                disabled={handingOver}
              >
                {handingOver ? 'Handing over…' : 'Hand over & leave'}
              </button>
            )}
            {onLeaveAll && (
              <button
                type="button"
                onClick={onLeaveAll}
                className={styles.leaveAllBtn}
                title="Disconnect all your tabs and devices from this room"
              >
                Leave all devices
              </button>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export default LeaveRoomDialog;
