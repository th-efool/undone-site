'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { sheetDrag, useKeyboardInset } from './mobile/phone';
import styles from './CohortBuilder.module.css';

export interface BuilderDialogProps {
  label: string;
  onClose: () => void;
  children: ReactNode;
  /** Render a dimmed full-screen backdrop; clicking it closes the dialog. */
  backdrop?: boolean;
  className?: string;
}

/** The single modal primitive for the builder: focus trap, Escape to close, focus returns to the opener. */
export function BuilderDialog({ label, onClose, children, backdrop = false, className }: BuilderDialogProps) {
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef(onClose); close.current = onClose;
  useKeyboardInset(backdrop);
  useEffect(() => {
    const invokingControl = document.activeElement as HTMLElement | null;
    const node = dialog.current!;
    const controls = () => [...node.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href]')];
    const preferred = node.querySelector<HTMLElement>('[data-autofocus]');
    (preferred ?? controls()[0] ?? node).focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); close.current(); }
      if (event.key !== 'Tab') return;
      const items = controls(); const first = items[0]; const last = items.at(-1);
      if (!first) { event.preventDefault(); node.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    node.addEventListener('keydown', keyboard);
    return () => { node.removeEventListener('keydown', keyboard); if (invokingControl?.isConnected) invokingControl.focus(); };
  }, []);
  const card = (
    <div
      className={className ? `${styles.modalCard} ${className}` : styles.modalCard}
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      data-sheet=""
    >
      {backdrop && <div className={styles.sheetHandle} aria-hidden="true" {...sheetDrag(onClose)} />}
      {children}
    </div>
  );
  if (!backdrop) return card;
  // Portal to <body> so no transformed or z-indexed ancestor can trap the backdrop under the header.
  return createPortal(
    <div
      className={styles.modalBackdrop}
      role="presentation"
      onMouseDown={event => { if (event.target === event.currentTarget) close.current(); }}
    >
      {card}
    </div>,
    document.body
  );
}
