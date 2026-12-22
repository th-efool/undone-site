'use client';

import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import styles from './PlaySheet.module.css';

interface PlaySheetProps {
  title: string;
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}

/** Bottom sheet of the player: drag the handle down, tap outside, press Escape or use the button to close. */
export function PlaySheet({ title, label, onClose, children }: PlaySheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<number | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const sheet = sheetRef.current!;
    sheet.focus({ preventScroll: true });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); return; }
      if (e.key !== 'Tab') return;
      const items = sheet.querySelectorAll<HTMLElement>('button:not(:disabled)');
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === sheet)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  const drop = (distance: number | null) => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    sheet.style.transform = distance ? `translateY(${Math.max(0, distance)}px)` : '';
    sheet.style.transition = distance ? 'none' : '';
  };

  return (
    <div className={styles.scrim} data-no-swipe="" onClick={onClose} role="presentation">
      <div
        ref={sheetRef}
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={styles.head}
          onPointerDown={(e) => {
            if ((e.target as Element).closest('button')) return;
            dragStart.current = e.clientY;
            try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* pointer already released */ }
          }}
          onPointerMove={(e) => { if (dragStart.current !== null) drop(e.clientY - dragStart.current); }}
          onPointerUp={(e) => {
            if (dragStart.current === null) return;
            const distance = e.clientY - dragStart.current;
            dragStart.current = null;
            if (distance > 80) onClose();
            else drop(null);
          }}
          onPointerCancel={() => { dragStart.current = null; drop(null); }}
        >
          <span className={styles.handle} aria-hidden="true" />
          <h2 className={styles.title}>{title}</h2>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Close tools menu">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className={styles.body}>{children}</div>
      </div>
    </div>
  );
}

export function SheetSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>{title}</h3>
      {children}
    </section>
  );
}
