'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Pencil, RotateCcw, Share2, Star, Trash2 } from 'lucide-react';
import type { NoteDocument, NotebookEntity } from '@/src/modules/notes/client/notes/models/notes.models';
import type { UseNotesResult } from '@/src/modules/notes/client/notes/hooks/useNotes';
import { ShareDialog } from '@/src/modules/notes/client/notes/components/ShareDialog';
import { NOTEBOOK_TONES } from '@/src/modules/notes/client/notes/notes.utils';
import { Sheet, SheetAction } from './Sheet';
import styles from './ItemSheets.module.css';

const starFill = (favorite: boolean) => (favorite ? 'currentColor' : 'none');

interface RenameFormProps {
  label: string;
  title: string;
  color?: string;
  onSave: (title: string, color?: string) => void;
}

function RenameForm({ label, title, color, onSave }: RenameFormProps) {
  const [value, setValue] = useState(title);
  const [picked, setPicked] = useState(color);

  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim()) onSave(value.trim(), picked);
      }}
    >
      <div className={styles.input}>
        <input
          autoFocus
          data-composite-input=""
          aria-label={label}
          value={value}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setValue(event.target.value)}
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
      <button type="submit" className={styles.save} disabled={!value.trim()}>
        Save
      </button>
    </form>
  );
}

interface NoteSheetProps {
  note: NoteDocument;
  actions: UseNotesResult['actions'];
  onTrash: (note: NoteDocument) => void;
  onClose: () => void;
}

export function NoteSheet({ note, actions, onTrash, onClose }: NoteSheetProps) {
  const [mode, setMode] = useState<'menu' | 'rename' | 'share'>('menu');
  const run = (action: () => void) => () => {
    action();
    onClose();
  };

  if (mode === 'share') {
    // ShareDialog renders in place, so it is moved out of the page to sit above the tab bar.
    return createPortal(
      <ShareDialog note={note} onClose={onClose} onSave={(patch) => actions.patchNote(note.id, patch)} />,
      document.body,
    );
  }
  if (mode === 'rename') {
    return (
      <Sheet title="Rename note" onClose={onClose}>
        <RenameForm
          label="Note title"
          title={note.title}
          onSave={(title) => run(() => actions.patchNote(note.id, { title }))()}
        />
      </Sheet>
    );
  }
  return (
    <Sheet title={note.title || 'Untitled Note'} onClose={onClose}>
      {note.archived ? (
        <>
          <SheetAction
            icon={<RotateCcw size={20} />}
            label="Restore note"
            onClick={run(() => actions.patchNote(note.id, { archived: false }))}
          />
          <SheetAction
            danger
            icon={<Trash2 size={20} />}
            label="Delete forever"
            onClick={run(() => actions.deleteNote(note.id))}
          />
        </>
      ) : (
        <>
          <SheetAction icon={<Pencil size={20} />} label="Rename" onClick={() => setMode('rename')} />
          <SheetAction
            icon={<Star size={20} fill={starFill(note.favorite)} />}
            label={note.favorite ? 'Remove from favorites' : 'Add to favorites'}
            onClick={run(() => actions.patchNote(note.id, { favorite: !note.favorite }))}
          />
          <SheetAction icon={<Share2 size={20} />} label="Share" onClick={() => setMode('share')} />
          <SheetAction
            icon={<Copy size={20} />}
            label="Duplicate"
            onClick={run(() => actions.duplicateNote(note.id))}
          />
          <SheetAction
            danger
            icon={<Trash2 size={20} />}
            label="Move to trash"
            onClick={run(() => onTrash(note))}
          />
        </>
      )}
    </Sheet>
  );
}

interface NotebookSheetProps {
  notebook: NotebookEntity;
  actions: UseNotesResult['actions'];
  /** Opens straight on the name and color form, used right after creating a notebook. */
  startEditing?: boolean;
  onClose: () => void;
}

export function NotebookSheet({ notebook, actions, startEditing = false, onClose }: NotebookSheetProps) {
  const [editing, setEditing] = useState(startEditing);
  const run = (action: () => void) => () => {
    action();
    onClose();
  };

  if (editing) {
    return (
      <Sheet title={startEditing ? 'Name your notebook' : 'Edit notebook'} onClose={onClose}>
        <RenameForm
          label="Notebook title"
          title={notebook.title}
          color={notebook.color}
          onSave={(title, color) => run(() => actions.patchNotebook(notebook.id, { title, color }))()}
        />
      </Sheet>
    );
  }
  return (
    <Sheet title={notebook.title} onClose={onClose}>
      {notebook.archived ? (
        <SheetAction
          icon={<RotateCcw size={20} />}
          label="Restore notebook"
          onClick={run(() => actions.archiveNotebook(notebook.id))}
        />
      ) : (
        <>
          <SheetAction icon={<Pencil size={20} />} label="Name and color" onClick={() => setEditing(true)} />
          <SheetAction
            icon={<Star size={20} fill={starFill(notebook.favorite)} />}
            label={notebook.favorite ? 'Remove from favorites' : 'Add to favorites'}
            onClick={run(() => actions.patchNotebook(notebook.id, { favorite: !notebook.favorite }))}
          />
        </>
      )}
      <SheetAction
        danger
        icon={<Trash2 size={20} />}
        label="Delete notebook"
        hint="Its notes are deleted too"
        onClick={run(() => actions.deleteNotebook(notebook.id))}
      />
    </Sheet>
  );
}
