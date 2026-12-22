'use client';
import { useLayoutEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { animate } from './motion';
import styles from './NotesKanban.module.css';

interface SheetProps {
  label: string;
  phone: boolean;
  onClose: () => void;
  children: (close: () => void) => ReactNode;
}

/** A modal bottom sheet on a phone, a light side panel that leaves the board usable on desktop. */
export function Sheet({ label, phone, onClose, children }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    // Opening moves focus to the first field. On a phone that would cover the sheet with the keyboard.
    if (phone) dialog.showModal();
    else dialog.show();
    const field = dialog.querySelector<HTMLElement>('[data-autofocus]');
    (field ?? dialog).focus();
    if (field instanceof HTMLTextAreaElement)
      field.setSelectionRange(field.value.length, field.value.length);
  }, [phone]);

  // A phone keyboard covers the page instead of resizing it: lift the sheet above it.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!phone || !viewport) return;
    const fit = () => {
      const covered =
        viewport.scale > 1.01 ? 0 : window.innerHeight - viewport.height - viewport.offsetTop;
      ref.current?.style.setProperty('--keyboard', `${Math.max(0, covered)}px`);
    };
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
    };
  }, [phone]);

  const close = async () => {
    if (closing.current) return;
    closing.current = true;
    const dialog = ref.current!;
    dialog.dataset.closing = '';
    await animate(
      dialog,
      phone ? [{ transform: 'translateY(100%)' }] : [{ opacity: 0, transform: 'translateX(12px)' }],
      phone ? 220 : 140,
    );
    onClose();
  };

  const pull = (event: PointerEvent<HTMLDivElement>) => {
    const dialog = ref.current!;
    const start = event.clientY;
    const grip = event.currentTarget;
    grip.setPointerCapture(event.pointerId);
    const distance = (e: globalThis.PointerEvent) => Math.max(0, e.clientY - start);
    const move = (e: globalThis.PointerEvent) => {
      dialog.style.transform = `translateY(${distance(e)}px)`;
    };
    const end = (e: globalThis.PointerEvent) => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      if (e.type === 'pointerup' && distance(e) > 80) void close();
      else {
        const from = dialog.style.transform;
        dialog.style.transform = '';
        dialog.animate?.([{ transform: from || 'none' }, { transform: 'none' }], {
          duration: 180,
          easing: 'ease-out',
        });
      }
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  };

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      className={phone ? styles.sheet : styles.panel}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        void close();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        void close();
      }}
      onClick={(event) => {
        if (phone && event.target === ref.current) void close();
      }}
    >
      {phone && (
        <div
          className={styles.grip}
          onPointerDown={pull}
        />
      )}
      {children(() => void close())}
    </dialog>
  );
}
