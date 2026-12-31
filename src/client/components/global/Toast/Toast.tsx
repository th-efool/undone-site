import { useState } from 'react';
import { CheckCircle2, XCircle, Info } from 'lucide-react';
import clsx from 'clsx';

import styles from './Toast.module.css';

export interface ToastProps {
  item: {
    id: string;
    type: 'success' | 'error' | 'info';
    message: string;
    detail?: string;
    diagnostics?: string;
    duration?: number;
    action?: { label: string; onPick: () => void };
    image?: string;
  };
  onClose: () => void;
}

const icons = {
  success: <CheckCircle2 size={18} />,
  error: <XCircle size={18} />,
  info: <Info size={18} />,
};

export function Toast({ item, onClose }: ToastProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!item.diagnostics) return;
    void navigator.clipboard?.writeText(item.diagnostics).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }).catch(() => undefined);
  };

  return (
    <div
      className={clsx(styles.toast, styles[`type-${item.type}`])}
      role={item.type === 'error' ? 'alert' : 'status'}
    >
      {item.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small picture of our own
        <img className={styles.image} src={item.image} alt="" />
      ) : <span className={styles.icon}>{icons[item.type]}</span>}
      <div className={styles.body}>
        <span className={styles.message}>{item.message}</span>
        {item.detail && <span className={styles.detail}>{item.detail}</span>}
        {(item.action || item.diagnostics) && (
          <div className={styles.actions}>
            {item.action && (
              <button type="button" className={styles.action} onClick={() => { item.action!.onPick(); onClose(); }}>
                {item.action.label}
              </button>
            )}
            {item.diagnostics && (
              <button type="button" className={styles.copyBtn} onClick={handleCopy}>
                {copied ? 'Copied' : 'Copy details'}
              </button>
            )}
          </div>
        )}
      </div>
      <button
        className={styles.closeButton}
        onClick={onClose}
        aria-label="Dismiss notification"
      >
        ×
      </button>
    </div>
  );
}
