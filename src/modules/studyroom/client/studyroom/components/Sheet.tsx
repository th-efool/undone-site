'use client';

import React, { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { usePullAway } from '@/src/client/feel/usePullAway';
import styles from './Sheet.module.css';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe';

/** Keeps a full-screen layer inside the visible area while the on-screen keyboard is open. */
function useVisualViewport(ref: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const layer = ref.current;
    if (!active || !viewport || !layer) return;

    const sync = () => {
      layer.style.setProperty('--vv-top', `${viewport.offsetTop}px`);
      layer.style.setProperty('--vv-height', `${viewport.height}px`);
      const focused = document.activeElement;
      if (focused?.matches('input, textarea') && layer.contains(focused)) {
        focused.scrollIntoView({ block: 'nearest' });
      }
    };
    sync();
    viewport.addEventListener('resize', sync);
    viewport.addEventListener('scroll', sync);
    return () => {
      viewport.removeEventListener('resize', sync);
      viewport.removeEventListener('scroll', sync);
    };
  }, [ref, active]);
}

export interface SheetProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /**
   * Always a bottom sheet on phones. On larger screens `side` docks at the right edge and leaves
   * the page usable, `dialog` centres over a scrim and keeps focus inside.
   */
  variant?: 'side' | 'dialog';
  /** false keeps the content alive but hidden (chat drafts, playing music). */
  open?: boolean;
  /** Fills the phone screen instead of hugging its content. */
  tall?: boolean;
  /** Extra control beside the close button. */
  action?: ReactNode;
  /** Pinned under the scrolling body. */
  footer?: ReactNode;
}

export function Sheet({
  title,
  onClose,
  children,
  variant = 'side',
  open = true,
  tall = false,
  action,
  footer,
}: SheetProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const pulled = usePullAway(onClose);
  const isDialog = variant === 'dialog';
  useVisualViewport(layerRef, open);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    // A field with autoFocus inside the sheet wins over the heading.
    if (!layerRef.current?.contains(before)) headingRef.current?.focus({ preventScroll: true });
    if (!isDialog) return;
    return () => before?.focus?.({ preventScroll: true });
  }, [open, isDialog]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    if (!isDialog || e.key !== 'Tab') return;
    const items = [...(layerRef.current?.querySelectorAll<HTMLElement>(`section :is(${FOCUSABLE})`) ?? [])].filter(
      (el) => el.offsetParent !== null
    );
    const first = items[0];
    const last = items[items.length - 1];
    if (!first) return;
    if (e.shiftKey && (document.activeElement === first || document.activeElement === headingRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const layer = (
    <div
      ref={layerRef}
      className={`${styles.layer} ${isDialog ? styles.dialog : styles.side} ${open ? '' : styles.closed}`}
      inert={!open}
      onKeyDown={handleKeyDown}
    >
      <button type="button" className={styles.scrim} tabIndex={-1} aria-label="Close panel" onClick={onClose} />
      <section
        ref={pulled}
        role="dialog"
        aria-modal={isDialog || undefined}
        aria-labelledby={titleId}
        className={`${styles.panel} ${tall ? styles.tall : ''}`}
      >
        <div className={styles.handle} aria-hidden="true" />
        <header className={styles.header}>
          <h2 id={titleId} ref={headingRef} tabIndex={-1} className={styles.title}>
            {title}
          </h2>
          {action}
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label={`Close ${title}`}>
            <X size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </header>
        <div className={styles.body}>{children}</div>
        {footer && <footer className={styles.footer}>{footer}</footer>}
      </section>
    </div>
  );

  return isDialog && typeof document !== 'undefined' ? createPortal(layer, document.body) : layer;
}
