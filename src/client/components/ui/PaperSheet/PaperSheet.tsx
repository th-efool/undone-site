'use client';

import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { usePullAway } from '@/src/client/feel/usePullAway';
import styles from './PaperSheet.module.css';

/** Classes for what usually lies on the paper: the main button, a second one, one that destroys, a quiet one, and two sizes of plain text. */
export const paper = { main: styles.main, soft: styles.soft, danger: styles.danger, plain: styles.plain, lead: styles.lead, quiet: styles.quiet };

/** What was in use on the page itself before the first of several papers in a row. */
let page: HTMLElement | null = null;
const inUse = () => {
  if (typeof document === 'undefined') return [];
  const now = document.activeElement as HTMLElement | null;
  if (!now?.closest('[role=dialog]')) page = now;
  return [now, page];
};
/** For `onCloseAutoFocus`: the focus goes back to where it was before this opened. */
export function useGiveBack() {
  const [before] = useState(inUse);
  return (event: Event) => { event.preventDefault(); before.find((one) => one?.isConnected)?.focus({ preventScroll: true }); };
}

/**
 * A paper card over the page; on phones it comes up from the bottom.
 * `size` makes it narrower. `footer` stays in sight while the rest scrolls. With `onSubmit` it is a form, so Enter does what the main button does.
 * On phones it can also be pulled down.
 * `keep`: a click beside it or a pull does not close it, because something is typed in it.
 */
export function PaperSheet({ title, onClose, wide, size, footer, onSubmit, keep, surface = 'auto', children }: {
  title: string; onClose: () => void; wide?: boolean; size?: 'small' | 'medium'; footer?: React.ReactNode; onSubmit?: () => void; keep?: boolean; surface?: 'auto' | 'paper' | 'dark'; children: React.ReactNode;
}) {
  const giveBack = useGiveBack();
  const pulled = usePullAway(onClose, { stay: keep });
  const inside = (
    <>
      <div className={styles.body}>{children}</div>
      {footer && <footer className={styles.footer}>{footer}</footer>}
    </>
  );
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.shade} />
        <Dialog.Content ref={pulled} className={styles.sheet} data-wide={wide || undefined} data-size={size} data-surface={surface === 'auto' ? undefined : surface} aria-describedby={undefined} onCloseAutoFocus={giveBack}
          onInteractOutside={keep ? (event) => event.preventDefault() : undefined}>
          <header className={styles.head}>
            <Dialog.Title className={styles.title}>{title}</Dialog.Title>
            <Dialog.Close className={styles.close} aria-label="Close"><X aria-hidden="true" /></Dialog.Close>
          </header>
          {onSubmit ? <form className={styles.form} onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); onSubmit(); }}>{inside}</form> : inside}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
