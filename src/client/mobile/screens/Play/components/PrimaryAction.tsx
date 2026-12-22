'use client';

import React from 'react';
import { ArrowRight, Check, Loader2, RotateCcw } from 'lucide-react';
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
      onClick={() => { triggerHaptic('success'); onPress(); }}
    >
      <Icon size={20} strokeWidth={2.2} className={status === 'pending' ? styles.spin : undefined} aria-hidden="true" />
      {label}
    </button>
  );
});
