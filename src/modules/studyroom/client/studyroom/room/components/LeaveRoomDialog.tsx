'use client';

import React, { useState } from 'react';
import { Sheet } from '../../components/Sheet';
import ui from '../../components/ui.module.css';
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

export function LeaveRoomDialog({ open, ...props }: LeaveRoomDialogProps) {
  return open ? <LeaveRoomContent {...props} /> : null;
}

function LeaveRoomContent({ onStay, onLeave, onLeaveAll, ownerHandover }: Omit<LeaveRoomDialogProps, 'open'>) {
  const [successor, setSuccessor] = useState('');
  const [handingOver, setHandingOver] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handOver = async () => {
    if (!ownerHandover) return;
    setHandingOver(true);
    setError(null);
    try {
      await ownerHandover.onHandOverAndLeave(successor || null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not hand over the room');
      setHandingOver(false);
    }
  };

  return (
    <Sheet title="Leave this room?" variant="dialog" onClose={onStay}>
      <p className={ui.note}>Tasks you added in this session will be cleared.</p>

      {ownerHandover && (
        <div className={ui.section}>
          <label className={ui.field}>
            New owner
            <select
              className={ui.input}
              value={successor}
              onChange={(e) => setSuccessor(e.target.value)}
              disabled={handingOver}
            >
              <option value="">Choose for me</option>
              {ownerHandover.candidates.map((c) => (
                <option key={c.userId} value={c.userId}>
                  {c.name}
                  {c.role && c.role !== 'PARTICIPANT' ? ` (${c.role.toLowerCase()})` : ''}
                </option>
              ))}
            </select>
          </label>
          <p className={ui.note}>They get a day to say yes. If they don’t, the room closes.</p>
          <button type="button" className={`${ui.secondary} ${styles.action}`} onClick={() => void handOver()} disabled={handingOver}>
            {handingOver ? 'Handing over' : 'Hand over & leave'}
          </button>
          {error && (
            <p className={ui.error} role="alert">
              {error}
            </p>
          )}
        </div>
      )}

      <div className={styles.actions}>
        <button type="button" className={`${ui.primary} ${styles.action}`} onClick={onLeave}>
          {ownerHandover ? 'Leave (stay owner)' : 'Leave room'}
        </button>
        <button type="button" className={`${ui.secondary} ${styles.action}`} onClick={onStay} autoFocus>
          Stay
        </button>
        {onLeaveAll && (
          <button type="button" className={`${ui.text} ${styles.everywhere}`} onClick={onLeaveAll}>
            Leave on all my devices
          </button>
        )}
      </div>
    </Sheet>
  );
}

export default LeaveRoomDialog;
