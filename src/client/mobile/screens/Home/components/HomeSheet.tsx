'use client';

import type { ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import styles from './HomeSheet.module.css';

interface HomeSheetProps {
  title: string;
  description?: string;
  trigger: ReactNode;
  children: ReactNode;
}

/** Bottom sheet for Home: focus trap, scroll lock and Escape come from Radix. */
export function HomeSheet({ title, description, trigger, children }: HomeSheetProps) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.scrim} />
        <Dialog.Content className={styles.sheet} {...(description ? {} : { 'aria-describedby': undefined })}>
          <span className={styles.handle} aria-hidden="true" />
          <header className={styles.header}>
            <Dialog.Title className={styles.title}>{title}</Dialog.Title>
            <Dialog.Close className={styles.close} aria-label="Close">
              <X size={20} aria-hidden="true" />
            </Dialog.Close>
          </header>
          {description && <Dialog.Description className={styles.description}>{description}</Dialog.Description>}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
