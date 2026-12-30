'use client';

import React from 'react';
import { ArrowRight, Check, Loader2, RotateCcw } from 'lucide-react';
import { play, sparks, SPRING } from '@undone/notes-board/feel';
import { triggerHaptic } from '@/src/client/utils/haptics';
import styles from './PrimaryAction.module.css';

export type PrimaryStatus = 'ready' | 'pending' | 'error' | 'completed';

export interface PrimaryActionProps {
  status: PrimaryStatus;
  hasNext: boolean;
  onPress: () => void;
}

const ICONS = { ready: Check, pending: Loader2, error: RotateCcw, completed: ArrowRight };

/** "Got it, next": completes the moment and moves on; also shows saving, retry and already done. */
export const PrimaryAction = React.memo(function PrimaryAction({ status, hasNext, onPress }: PrimaryActionProps) {
  const Icon = status === 'completed' && !hasNext ? Check : ICONS[status];
  const label = {
    ready: hasNext ? 'Got it, next' : 'Got it',
    pending: 'Saving',
    error: 'Try again',
    completed: hasNext ? 'Next' : 'Done',
  }[status];
  return (
    <button
      type="button"
      className={styles.primary}
      disabled={status === 'pending'}
      aria-busy={status === 'pending' || undefined}
      onClick={(event) => {
        triggerHaptic('success');
        play(event.currentTarget, [{ transform: 'scale(0.92)' }, { transform: 'none' }], 380, SPRING);
        if (status === 'ready') {
          const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
          sparks(left + width / 2, top + height / 2, ['#ffffff', '#7a5cff', '#ffd477', '#ff8a5c']);
        }
        onPress();
      }}
    >
      <Icon size={20} strokeWidth={2.2} className={status === 'pending' ? styles.spin : undefined} aria-hidden="true" />
      {label}
    </button>
  );
});
