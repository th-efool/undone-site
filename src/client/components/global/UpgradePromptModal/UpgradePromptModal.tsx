'use client';

import React from 'react';
import Link from 'next/link';
import styles from './UpgradePromptModal.module.css';

interface UpgradePromptModalProps {
  open: boolean;
  title?: string;
  message: string;
  onClose: () => void;
}

export function UpgradePromptModal({
  open,
  title = 'Upgrade your Undone plan',
  message,
  onClose,
}: UpgradePromptModalProps) {
  if (!open) return null;
  return (
    <div className={styles.backdrop} role="presentation" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upgrade-modal-title"
        className={styles.dialog}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="upgrade-modal-title" style={{ margin: 0, fontSize: 20 }}>
          {title}
        </h2>
        <p style={{ margin: 0, fontSize: 14, opacity: 0.85, lineHeight: 1.5 }}>{message}</p>
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={onClose}>
            Not now
          </button>
          <Link href="/settings/plans?tab=billing" className={styles.primary} onClick={onClose}>
            See Plans
          </Link>
        </div>
      </div>
    </div>
  );
}
