'use client';

import { useState, type ReactNode } from 'react';
import { Dialog } from '@/src/client/components/ui/Dialog';
import { pageLook } from '@/src/modules/notes/client/notes/pageLook';
import styles from './Sheet.module.css';

interface SheetProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** Bottom sheet: drag handle, title, visible close button. Focus handling comes from Dialog. */
export function Sheet({ title, onClose, children }: SheetProps) {
  const [look] = useState(() => pageLook());
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.sheet} style={look} aria-describedby={undefined} tabIndex={-1}
          onOpenAutoFocus={(event) => {
            // The sheet itself, not its first row, which would be drawn as if chosen.
            const sheet = event.currentTarget as HTMLElement;
            if (sheet.querySelector('input')) return;
            event.preventDefault();
            sheet.focus();
          }}>
          <Dialog.Title className={styles.title}>{title}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

interface SheetActionProps {
  icon: ReactNode;
  label: string;
  hint?: string;
  danger?: boolean;
  onClick: () => void;
}

export function SheetAction({ icon, label, hint, danger, onClick }: SheetActionProps) {
  return (
    <button type="button" className={styles.action} data-danger={danger || undefined} onClick={onClick}>
      {icon}
      <span className={styles.actionText}>
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </button>
  );
}
