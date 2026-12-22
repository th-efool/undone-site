import { Check, ChevronDown, FileText, Layout } from 'lucide-react';
import { type MouseEvent, useEffect, useState } from 'react';

import type { NoteDocument } from '../models/notes.models';

import styles from '../Notes.module.css';

export interface CanvasSwitcherProps {
  open: boolean;
  onToggle: (event: MouseEvent) => void;
  onClose: () => void;
  notes: NoteDocument[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  title?: string;
  onTitleChange?: (title: string) => void;
  notebookTitle?: string;
  disabled?: boolean;
}

export function CanvasSwitcher({
  open,
  onToggle,
  onClose,
  notes,
  selectedId,
  onSelect,
  title,
  onTitleChange,
  disabled = false,
}: CanvasSwitcherProps) {
  const selectedIndex = Math.max(
    0,
    notes.findIndex((note) => note.id === selectedId),
  );
  const [focusIndex, setFocusIndex] = useState(selectedIndex);
  const selectedNote = notes.find((note) => note.id === selectedId);
  const displayTitle = title ?? selectedNote?.title ?? 'Select note';

  useEffect(() => {
    if (!open) return;
    window.addEventListener('pointerdown', onClose);
    return () => window.removeEventListener('pointerdown', onClose);
  }, [open, onClose]);

  return (
    <div className={styles.canvasSwitcher} onPointerDown={(event) => event.nativeEvent.stopPropagation()}>
      <div className={styles.canvasSwitchControl}>
        {selectedId && onTitleChange ? (
          <input
            type="text"
            data-composite-input=""
            className={styles.titleInputTop}
            value={displayTitle}
            onChange={(e) => onTitleChange(e.target.value)}
                        onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') {
                (e.target as HTMLInputElement).blur();
              }
            }}
            placeholder="Note title"
            onClick={(e) => e.stopPropagation()}
            aria-label="Edit note title"
          />
        ) : (
          <span className={styles.canvasSwitchTitle}>{displayTitle}</span>
        )}
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label="Switch note dropdown"
          disabled={disabled}
          className={styles.canvasSwitchButton}
          onClick={(event) => {
            event.stopPropagation();
            onToggle(event);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setFocusIndex((index) => Math.min(notes.length - 1, index + 1));
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              setFocusIndex((index) => Math.max(0, index - 1));
            }
            if (event.key === 'Enter' && open && notes[focusIndex]) {
              event.preventDefault();
              onSelect(notes[focusIndex].id);
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              onClose();
            }
          }}
        >
          <ChevronDown size={14} className={open ? styles.chevronOpen : styles.chevron} />
        </button>
      </div>

      {open && (
        <div
          className={styles.canvasMenu}
          role="listbox"
          tabIndex={-1}
          onClick={(event) => event.stopPropagation()}
        >
          {notes.length === 0 ? (
            <div className={styles.emptyCanvasItem}>No notes in notebook</div>
          ) : (
                        notes.map((note, index) => {
              const isSelected = note.id === selectedId;
              const isFocused = index === focusIndex;
              return (
                <button
                  key={note.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`${styles.canvasMenuItem} ${isSelected ? styles.selectedCanvas : ''} ${
                    isFocused ? styles.focusedCanvas : ''
                  }`}
                  onMouseEnter={() => setFocusIndex(index)}
                  onClick={() => onSelect(note.id)}
                >
                  <div className={styles.canvasMenuItemLeft}>
                    {note.contentType === 'kanban' ? (
                      <Layout size={14} className={styles.canvasItemIcon} />
                    ) : (
                      <FileText size={14} className={styles.canvasItemIcon} />
                    )}
                    <span className={styles.canvasMenuItemTitle}>
                      {note.title || 'Untitled Note'}
                    </span>
                  </div>
                  {isSelected && <Check size={14} className={styles.checkIcon} />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
