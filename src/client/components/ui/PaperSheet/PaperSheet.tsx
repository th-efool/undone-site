'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import styles from './PaperSheet.module.css';

/** Classes for what usually lies on the paper: the main button, a quiet one, and two sizes of plain text. */
export const paper = { main: styles.main, plain: styles.plain, lead: styles.lead, quiet: styles.quiet };

/** A paper card over the page; on phones it comes up from the bottom. */
export function PaperSheet({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: React.ReactNode }) {
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.shade} />
        <Dialog.Content className={styles.sheet} data-wide={wide || undefined} aria-describedby={undefined}>
          <header className={styles.head}>
            <Dialog.Title className={styles.title}>{title}</Dialog.Title>
            <Dialog.Close className={styles.close} aria-label="Close"><X aria-hidden="true" /></Dialog.Close>
          </header>
          <div className={styles.body}>{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
