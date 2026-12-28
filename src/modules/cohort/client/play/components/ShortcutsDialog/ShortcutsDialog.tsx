'use client';

import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import styles from './ShortcutsDialog.module.css';

interface ShortcutsDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ShortcutItem {
  action: string;
  keys: string[];
}

const PLAYING_SHORTCUTS: ShortcutItem[] = [
  { action: 'Play or pause', keys: ['Space', 'K'] },
  { action: 'Next', keys: ['→', 'L'] },
  { action: 'Previous', keys: ['←', 'J'] },
  { action: 'Full screen', keys: ['F'] },
  { action: 'Sound on or off', keys: ['M'] },
];

const SAVING_SHORTCUTS: ShortcutItem[] = [
  { action: 'Save a picture', keys: ['S'] },
  { action: 'Write a note', keys: ['N'] },
  { action: 'Record a voice note, or stop', keys: ['V'] },
  { action: 'Bookmark', keys: ['B'] },
];

const TIMELINE_SHORTCUTS: ShortcutItem[] = [
  { action: '10 seconds back or ahead', keys: ['←', '→'] },
  { action: '30 seconds back or ahead', keys: ['PgUp', 'PgDn'] },
  { action: 'Start or end', keys: ['Home', 'End'] },
];

const ANYWHERE_SHORTCUTS: ShortcutItem[] = [
  { action: 'Choose a channel', keys: ['C'] },
  { action: 'Close what is open', keys: ['Esc'] },
  { action: 'This list', keys: ['?'] },
];

const SECTIONS = [
  { title: 'Playing', items: PLAYING_SHORTCUTS },
  { title: 'Saving to notes', items: SAVING_SHORTCUTS },
  { title: 'On the timeline', items: TIMELINE_SHORTCUTS },
  { title: 'Anywhere', items: ANYWHERE_SHORTCUTS },
];

export function ShortcutsDialog({ isOpen, onClose }: ShortcutsDialogProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousActiveElementRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    previousActiveElementRef.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab') {
        if (!dialogRef.current) return;
        const focusableElements = dialogRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusableElements.length === 0) {
          e.preventDefault();
          return;
        }

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (e.shiftKey && document.activeElement === firstElement) {
          e.preventDefault();
          lastElement.focus();
        } else if (!e.shiftKey && document.activeElement === lastElement) {
          e.preventDefault();
          firstElement.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previousActiveElementRef.current?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={styles.overlay}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-dialog-title"
    >
      <div ref={dialogRef} className={styles.dialog}>
        <header className={styles.header}>
          <h2 id="shortcuts-dialog-title" className={styles.title}>
            Keyboard shortcuts
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            className={styles.closeIconBtn}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </header>

        <div className={styles.cols}>
          {SECTIONS.map((section) => (
            <section key={section.title} className={styles.section} aria-label={section.title}>
              <h3>{section.title}</h3>
              {section.items.map((item) => (
                <div key={item.action} className={styles.shortcutRow}>
                  <span>{item.action}</span>
                  {item.keys.map((k) => (
                    <kbd key={k}>{k}</kbd>
                  ))}
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
