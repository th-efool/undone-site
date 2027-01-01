'use client';

import { useState } from 'react';
import { Archive, Copy, LayoutGrid, Pencil, RotateCcw, Settings2, Share2, Star, Trash2 } from 'lucide-react';
import type { NoteDocument, NotebookEntity } from '@/src/modules/notes/client/notes/models/notes.models';
import type { UseNotesResult } from '@/src/modules/notes/client/notes/hooks/useNotes';
import { tidyUp, type Arranged } from '@/src/modules/notes/client/notes/hooks/useArranged';
import { CaptureSettingsDialog } from '@/src/modules/notes/shared/capture/CaptureSettingsDialog';
import { lookOf } from '@/src/modules/notes/shared/capture/looks';
import { ShareDialog } from '@/src/modules/notes/client/notes/components/ShareDialog';
import { NameForm } from '@/src/modules/notes/client/notes/components/NameForm';
import { Sheet, SheetAction } from './Sheet';
import styles from './ItemSheets.module.css';

const starFill = (favorite: boolean) => (favorite ? 'currentColor' : 'none');

interface NoteSheetProps {
  note: NoteDocument;
  userId: string | null;
  actions: UseNotesResult['actions'];
  onMessage: (message: string) => void;
  onArranged: Arranged;
  onTrash: (note: NoteDocument) => void;
  onClose: () => void;
}

export function NoteSheet({ note, userId, actions, onMessage, onArranged, onTrash, onClose }: NoteSheetProps) {
  const [mode, setMode] = useState<'menu' | 'rename' | 'share'>('menu');
  const run = (action: () => void) => () => {
    action();
    onClose();
  };

  if (mode === 'share') {
    return <ShareDialog note={note} userId={userId} onMessage={onMessage} onClose={onClose} />;
  }
  if (mode === 'rename') {
    return (
      <Sheet title="Rename note" onClose={onClose}>
        <NameForm
          label="Note title"
          value={note.title}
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
            icon={<Archive size={20} />}
            label={note.away ? 'Take out of archive' : 'Archive'}
            onClick={run(() => actions.patchNote(note.id, { away: !note.away }))}
          />
          {note.capture && userId && (
            <SheetAction
              icon={<LayoutGrid size={20} />}
              label="Tidy up"
              hint="Line everything up again"
              onClick={run(() => void tidyUp(userId, note.id, onArranged))}
            />
          )}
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
  userId: string | null;
  onArranged: Arranged;
  actions: UseNotesResult['actions'];
  /** Opens straight on the name and color form, used right after creating a notebook. */
  startEditing?: boolean;
  onClose: () => void;
}

export function NotebookSheet({ notebook, userId, onArranged, actions, startEditing = false, onClose }: NotebookSheetProps) {
  const [editing, setEditing] = useState(startEditing);
  const [organising, setOrganising] = useState(false);
  const run = (action: () => void) => () => {
    action();
    onClose();
  };

  if (organising && userId) {
    return (
      <CaptureSettingsDialog
        userId={userId}
        notebookId={notebook.id}
        onSaved={(undo) => onArranged('Settings saved.', undo)}
        onFailed={onArranged}
        onClose={onClose}
      />
    );
  }
  if (editing) {
    return (
      <Sheet title={startEditing ? 'Name your notebook' : 'Edit notebook'} onClose={onClose}>
        <NameForm
          label="Notebook title"
          value={notebook.title}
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
          <SheetAction
            icon={<Archive size={20} />}
            label={notebook.away ? 'Take out of archive' : 'Archive'}
            onClick={run(() => actions.patchNotebook(notebook.id, { away: !notebook.away }))}
          />
          {notebook.capture && userId && (
            <SheetAction
              icon={<Settings2 size={20} />}
              label="How notes are sorted"
              hint={lookOf(notebook.capture.settings)}
              onClick={() => setOrganising(true)}
            />
          )}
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
