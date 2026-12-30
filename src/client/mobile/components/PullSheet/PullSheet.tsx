'use client';

import type { ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { usePullDown } from './usePullDown';
import styles from './PullSheet.module.css';

interface PullSheetProps {
  title: string;
  onClose: () => void;
  /** Never lower than most of the screen, for contents that change size. */
  tall?: boolean;
  children: ReactNode;
}

/** Comes up from the bottom and goes away when pulled down, from anywhere in it. Shown while it is rendered. */
export function PullSheet({ title, onClose, tall, children }: PullSheetProps) {
  const sheet = usePullDown(onClose);
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.shade} />
        <Dialog.Content ref={sheet} className={styles.sheet} data-tall={tall || undefined} aria-describedby={undefined} onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }}>
          <header className={styles.head}>
            <Dialog.Title className={styles.title}>{title}</Dialog.Title>
            <Dialog.Close className={styles.close} aria-label="Close"><X size={20} aria-hidden="true" /></Dialog.Close>
          </header>
          <div className={styles.body}>{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
