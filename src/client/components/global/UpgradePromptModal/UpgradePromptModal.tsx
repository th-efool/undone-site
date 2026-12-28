'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import styles from './UpgradePromptModal.module.css';

export interface UpgradePromptDetail {
  title?: string;
  message: string;
  code?: string;
  upgradeHref?: string;
}

const UPGRADE_PROMPT_EVENT = 'undone:upgrade-prompt';

export function openUpgradePrompt(detail: UpgradePromptDetail) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<UpgradePromptDetail>(UPGRADE_PROMPT_EVENT, { detail }));
}

interface UpgradePromptModalProps {
  open: boolean;
  title?: string;
  message: string;
  ctaHref?: string;
  ctaLabel?: string;
  onClose: () => void;
}

export function UpgradePromptModal({
  open,
  title = 'Upgrade your Undone plan',
  message,
  ctaHref = '/settings/plans?tab=billing',
  ctaLabel = 'See Plans',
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
          <Link href={ctaHref} className={styles.primary} onClick={onClose}>
            {ctaLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}

export function GlobalUpgradePromptHost() {
  const [detail, setDetail] = useState<UpgradePromptDetail | null>(null);

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<UpgradePromptDetail>;
      if (custom.detail?.message) {
        setDetail(custom.detail);
      }
    };
    window.addEventListener(UPGRADE_PROMPT_EVENT, handler);
    return () => window.removeEventListener(UPGRADE_PROMPT_EVENT, handler);
  }, []);

  const isGuest = detail?.code === 'GUEST_RESTRICTED';
  const ctaHref = isGuest ? '/auth' : detail?.upgradeHref ?? '/settings/plans?tab=billing';
  const ctaLabel = isGuest ? 'Sign in / Create account' : 'See Plans';

  return (
    <UpgradePromptModal
      open={Boolean(detail)}
      title={detail?.title}
      message={detail?.message ?? ''}
      ctaHref={ctaHref}
      ctaLabel={ctaLabel}
      onClose={() => setDetail(null)}
    />
  );
}
