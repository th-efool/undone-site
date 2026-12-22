'use client';

import React, { useEffect, useId, useRef, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { X } from 'lucide-react';
import styles from './Sheet.module.css';

const DISMISS_DISTANCE_PX = 90;

/** Keeps a full-screen layer inside the visible area while the on-screen keyboard is open. */
export function useVisualViewport(ref: RefObject<HTMLElement | null>, active = true) {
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

/** Drag handle for a phone sheet. Must be the first child of the sheet panel. Hidden above 768px. */
export function SheetHandle({ onClose }: { onClose?: () => void }) {
  const startY = useRef<number | null>(null);

  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (startY.current === null) return;
    e.currentTarget.parentElement!.style.transform = `translateY(${Math.max(0, e.clientY - startY.current)}px)`;
  };

  const release = (e: PointerEvent<HTMLDivElement>) => {
    if (startY.current === null) return;
    const distance = e.clientY - startY.current;
    startY.current = null;
    e.currentTarget.parentElement!.style.transform = '';
    if (e.type === 'pointerup' && distance > DISMISS_DISTANCE_PX) onClose?.();
  };

  return (
    <div
      className={styles.handle}
      aria-hidden="true"
      onPointerDown={(e) => {
        startY.current = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={drag}
      onPointerUp={release}
      onPointerCancel={release}
    />
  );
}

export interface SheetProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** false keeps the content alive but hidden (chat drafts, playing music). */
  open?: boolean;
  /** Fills the screen instead of hugging its content. */
  tall?: boolean;
}

export function Sheet({ title, onClose, children, open = true, tall = false }: SheetProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  useVisualViewport(layerRef, open);

  useEffect(() => {
    if (open) headingRef.current?.focus({ preventScroll: true });
  }, [open]);

  return (
    <div ref={layerRef} className={`${styles.layer} ${open ? '' : styles.closed}`} inert={!open}>
      <button type="button" className={styles.scrim} tabIndex={-1} aria-label="Close panel" onClick={onClose} />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`${styles.panel} ${tall ? styles.tall : ''}`}
      >
        <SheetHandle onClose={onClose} />
        <header className={styles.header}>
          <h2 id={titleId} ref={headingRef} tabIndex={-1} className={styles.title}>
            {title}
          </h2>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label={`Close ${title}`}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className={styles.body}>{children}</div>
      </section>
    </div>
  );
}
