'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NOTEBOOK_TONES } from '../notes.utils';
import styles from './ui.module.css';

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.target === event.currentTarget && isOutside(event) && onClose()}
    >
      <h2>{title}</h2>
      {children}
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
  const [name, setName] = useState(value);
  const [picked, setPicked] = useState(color);

  return (
    <Dialog title={title} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) return;
          onSave(name.trim(), picked);
          onClose();
        }}
      >
        <div className={styles.field}>
          <input
            autoFocus
            data-composite-input=""
            aria-label={label}
            value={name}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        {color !== undefined && (
          <div className={styles.colors} role="radiogroup" aria-label="Notebook color">
            {Object.entries(NOTEBOOK_TONES).map(([stored, tone], index) => (
              <button
                key={stored}
                type="button"
                role="radio"
                aria-checked={picked === stored}
                aria-label={`Color ${index + 1}`}
                className={styles.color}
                style={{ color: tone }}
                onClick={() => setPicked(stored)}
              />
            ))}
          </div>
        )}
        <div className={styles.dialogActions}>
          <button type="button" className={styles.quiet} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={styles.primary} disabled={!name.trim()}>
            Save
          </button>
        </div>
      </form>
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
    <Dialog title={title} onClose={onClose}>
      <p>{text}</p>
      <div className={styles.dialogActions}>
        <button type="button" className={styles.quiet} autoFocus onClick={onClose}>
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
