'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { NameForm } from '../components/NameForm';
import { pageLook } from '../pageLook';
import styles from './ui.module.css';

/** A window of the notes: the colours of the page behind it, one short heading and a cross. */
export function Dialog({ title, hint, wide, onClose, children }: { title: string; hint?: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [look] = useState(() => pageLook());

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // The window itself, unless there is a field or a safe answer to start on.
    if (!dialog?.querySelector('input') && !dialog?.querySelector('[data-first]')) dialog?.focus();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      data-wide={wide || undefined}
      style={look}
      aria-label={title}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.target === event.currentTarget && isOutside(event) && onClose()}
    >
      <h2>{title}</h2>
      {hint && <p>{hint}</p>}
      {children}
      <button type="button" className={styles.cross} aria-label="Close" onClick={onClose}><X size={18} aria-hidden="true" /></button>
    </dialog>
  );
}

/** A press on the backdrop targets the dialog itself, so its box tells the two apart. */
function isOutside(event: { currentTarget: Element; clientX: number; clientY: number }) {
  const box = event.currentTarget.getBoundingClientRect();
  return (
    event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
  );
}

export function NameDialog({
  title,
  label,
  value,
  color,
  onSave,
  onClose,
}: {
  title: string;
  label: string;
  value: string;
  /** Given for a notebook, which also has a color. */
  color?: string;
  onSave: (name: string, color?: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <div className={styles.body}>
        <NameForm label={label} value={value} color={color} onSave={(name, picked) => { onSave(name, picked); onClose(); }} />
      </div>
    </Dialog>
  );
}

export function ConfirmDialog({
  title,
  text,
  action,
  onConfirm,
  onClose,
}: {
  title: string;
  text: string;
  action: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog title={title} hint={text} onClose={onClose}>
      <div className={styles.dialogActions}>
        <button type="button" className={styles.quiet} autoFocus data-first="" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className={styles.danger}
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {action}
        </button>
      </div>
    </Dialog>
  );
}
