'use client';

import { useState } from 'react';
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Copy,
  FolderInput,
  Kanban,
  NotebookPen,
  LayoutGrid,
  Palette,
  Pencil,
  PenLine,
  RotateCcw,
  Settings2,
  Share2,
  Star,
  Trash2,
} from 'lucide-react';
import { lookOf } from '../../../shared/capture/looks';
import type { UseNotesResult } from '../hooks/useNotes';
import type { CreateKind } from '../hooks/useNotesView';
import type { NoteDocument, NotebookEntity } from '../models/notes.models';
import { notebookTone } from '../notes.utils';
import { Menu, MenuItem, type MenuAt } from './Menu';
import { NotebookMark } from './NotebookMark';

interface MenuBase {
  at: MenuAt;
  onClose: () => void;
}

const star = (on: boolean) => <Star size={17} fill={on ? 'currentColor' : 'none'} />;

export function CreateMenu({ at, onClose, onCreate }: MenuBase & { onCreate: (kind: CreateKind) => void }) {
  const pick = (kind: CreateKind) => () => {
    onClose();
    onCreate(kind);
  };
  return (
    <Menu at={at} label="Create" onClose={onClose}>
      <MenuItem icon={<PenLine size={17} />} hint="Write, draw and add pictures" onClick={pick('canvas')}>
        Note
      </MenuItem>
      <MenuItem icon={<Kanban size={17} />} hint="Cards in columns" onClick={pick('kanban')}>
        Board
      </MenuItem>
      <MenuItem icon={<NotebookPen size={17} />} hint="Keeps notes together" onClick={pick('notebook')}>
        Notebook
      </MenuItem>
    </Menu>
  );
}

export function NoteMenu({
  at,
  note,
  notebooks,
  actions,
  onRename,
  onShare,
  onTidy,
  onTrash,
  onDelete,
  onClose,
}: MenuBase & {
  note: NoteDocument;
  notebooks: NotebookEntity[];
  actions: UseNotesResult['actions'];
  onRename: () => void;
  onShare: () => void;
  /** For a note that collects a lesson. */
  onTidy?: () => void;
  onTrash: () => void;
  onDelete: () => void;
}) {
  const [moving, setMoving] = useState(false);
  const run = (action: () => void) => () => {
    onClose();
    action();
  };

  if (note.archived) {
    return (
      <Menu at={at} label="Note options" onClose={onClose}>
        <MenuItem
          icon={<RotateCcw size={17} />}
          onClick={run(() => actions.patchNote(note.id, { archived: false }))}
        >
          Restore
        </MenuItem>
        <MenuItem danger icon={<Trash2 size={17} />} onClick={run(onDelete)}>
          Delete forever
        </MenuItem>
      </Menu>
    );
  }

  const others = notebooks.filter((notebook) => !notebook.archived && notebook.id !== note.notebookId);
  if (moving) {
    return (
      <Menu key="move" at={at} label="Move to notebook" onClose={onClose}>
        <MenuItem icon={<ChevronLeft size={17} />} onClick={() => setMoving(false)}>
          Move to
        </MenuItem>
        <hr />
        {others.map((notebook) => (
          <MenuItem
            key={notebook.id}
            icon={<NotebookMark tone={notebookTone(notebook.color)} icon={notebook.icon} />}
            onClick={run(() => actions.moveNote(note.id, notebook.id))}
          >
            {notebook.title}
          </MenuItem>
        ))}
      </Menu>
    );
  }

  return (
    <Menu at={at} label="Note options" onClose={onClose}>
      <MenuItem icon={<Pencil size={17} />} onClick={run(onRename)}>
        Rename
      </MenuItem>
      <MenuItem
        icon={star(note.favorite)}
        onClick={run(() => actions.patchNote(note.id, { favorite: !note.favorite }))}
      >
        {note.favorite ? 'Remove from favorites' : 'Add to favorites'}
      </MenuItem>
      <MenuItem icon={<Copy size={17} />} onClick={run(() => actions.duplicateNote(note.id))}>
        Duplicate
      </MenuItem>
      {others.length > 0 && (
        <MenuItem
          icon={<FolderInput size={17} />}
          trailing={<ChevronRight size={15} />}
          onClick={() => setMoving(true)}
        >
          Move to
        </MenuItem>
      )}
      <MenuItem icon={<Share2 size={17} />} onClick={run(onShare)}>
        Share
      </MenuItem>
      {onTidy && (
        <>
          <hr />
          <MenuItem icon={<LayoutGrid size={17} />} hint="Line everything up again" onClick={run(onTidy)}>
            Tidy up
          </MenuItem>
        </>
      )}
      <hr />
      <MenuItem icon={<Archive size={17} />} onClick={run(() => actions.patchNote(note.id, { away: !note.away }))}>
        {note.away ? 'Take out of archive' : 'Archive'}
      </MenuItem>
      <MenuItem danger icon={<Trash2 size={17} />} onClick={run(onTrash)}>
        Move to trash
      </MenuItem>
    </Menu>
  );
}

export function NotebookMenu({
  at,
  notebook,
  actions,
  onCreate,
  onRename,
  onStyleRules,
  onSettings,
  onTrash,
  onDelete,
  onClose,
}: MenuBase & {
  notebook: NotebookEntity;
  actions: UseNotesResult['actions'];
  onCreate: (kind: CreateKind) => void;
  onRename: () => void;
  onStyleRules?: () => void;
  /** For a notebook that collects lessons. */
  onSettings?: () => void;
  onTrash: () => void;
  onDelete: () => void;
}) {
  const run = (action: () => void) => () => {
    onClose();
    action();
  };
  if (notebook.archived) {
    return (
      <Menu at={at} label="Notebook options" onClose={onClose}>
        <MenuItem icon={<RotateCcw size={17} />} onClick={run(() => actions.archiveNotebook(notebook.id))}>
          Restore
        </MenuItem>
        <MenuItem danger icon={<Trash2 size={17} />} onClick={run(onDelete)}>
          Delete forever
        </MenuItem>
      </Menu>
    );
  }
  return (
    <Menu at={at} label="Notebook options" onClose={onClose}>
      <MenuItem icon={<PenLine size={17} />} onClick={run(() => onCreate('canvas'))}>
        New note
      </MenuItem>
      <MenuItem icon={<Kanban size={17} />} onClick={run(() => onCreate('kanban'))}>
        New board
      </MenuItem>
      <hr />
      <MenuItem icon={<Pencil size={17} />} onClick={run(onRename)}>
        Name and color
      </MenuItem>
      {onStyleRules && (
        <MenuItem icon={<Palette size={17} />} hint="Backgrounds, grids &amp; new note colors" onClick={run(onStyleRules)}>
          Color &amp; grid rules
        </MenuItem>
      )}
      <MenuItem
        icon={star(notebook.favorite)}
        onClick={run(() => actions.patchNotebook(notebook.id, { favorite: !notebook.favorite }))}
      >
        {notebook.favorite ? 'Remove from favorites' : 'Add to favorites'}
      </MenuItem>
      {onSettings && (
        <MenuItem icon={<Settings2 size={17} />} hint={lookOf(notebook.capture?.settings)} onClick={run(onSettings)}>
          How notes are sorted
        </MenuItem>
      )}
      <hr />
      <MenuItem icon={<Archive size={17} />} onClick={run(() => actions.patchNotebook(notebook.id, { away: !notebook.away }))}>
        {notebook.away ? 'Take out of archive' : 'Archive'}
      </MenuItem>
      <MenuItem danger icon={<Trash2 size={17} />} onClick={run(onTrash)}>
        Move to trash
      </MenuItem>
    </Menu>
  );
}
