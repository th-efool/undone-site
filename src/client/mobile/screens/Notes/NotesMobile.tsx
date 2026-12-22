'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import type { UseNotesResult } from '@/src/modules/notes/client/notes/hooks/useNotes';
import type { NoteDocument } from '@/src/modules/notes/client/notes/models/notes.models';
import type { CreateKind } from './components/CreateSheet';
import { NoteSheet } from './components/ItemSheets';
import { useNotesView, type NotesList } from './hooks';
import { CanvasScreen } from './screens/CanvasScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ListScreen } from './screens/ListScreen';
import styles from './NotesMobile.module.css';

interface NotesMobileProps {
  model: UseNotesResult;
}

/**
 * Three stacked layers: notebooks, a list, a note. A covered layer stays mounted, so its scroll
 * position, search and tab are untouched when the user comes back.
 */
export function NotesMobile({ model: notes }: NotesMobileProps) {
  const { state, actions } = notes;
  const { view, open, back } = useNotesView();
  const [optionsFor, setOptionsFor] = useState<string | null>(null);
  const [trashed, setTrashed] = useState<NoteDocument | null>(null);
  const [newNotebookId, setNewNotebookId] = useState<string | null>(null);

  const findNote = (id: string | null) => state?.notes.find((note) => note.id === id);
  const openedNote = findNote(view.noteId);
  const optionsNote = findNote(optionsFor);
  const list =
    view.list?.filter === 'notebook' && !state?.notebooks.some((item) => item.id === view.list?.notebookId)
      ? null
      : view.list;

  const openNote = useCallback(
    (noteId: string) => {
      actions.selectNote(noteId);
      open({ ...view, noteId });
    },
    [actions, open, view],
  );

  const openList = useCallback(
    (next: NotesList) => {
      if (next.notebookId) actions.selectNotebook(next.notebookId);
      open({ list: next, noteId: null });
    },
    [actions, open],
  );

  // The notes model makes the id, so a new item opens once the model has selected it.
  const pendingRef = useRef<{ notebook: boolean; before: string | null } | null>(null);
  const selectedNotebookId = state?.selectedNotebookId ?? null;
  const selectedNoteId = state?.selectedNoteId ?? null;

  const create = (kind: CreateKind, notebookId?: string) => {
    const notebook = kind === 'notebook';
    pendingRef.current = { notebook, before: notebook ? selectedNotebookId : selectedNoteId };
    if (kind === 'notebook') {
      actions.createNotebook();
      return;
    }
    if (!notebookId) actions.createNotebook();
    actions.createNote(notebookId, { contentType: kind });
  };

  useEffect(() => {
    const pending = pendingRef.current;
    const id = pending?.notebook ? selectedNotebookId : selectedNoteId;
    if (!pending || !id || id === pending.before) return;
    pendingRef.current = null;
    if (pending.notebook) {
      setNewNotebookId(id);
      openList({ filter: 'notebook', notebookId: id });
    } else {
      openNote(id);
    }
  }, [selectedNotebookId, selectedNoteId, openList, openNote]);

  // The open note or notebook was deleted, here or in another tab: step out of it.
  const wasShownRef = useRef(false);
  const isOpen = Boolean(view.noteId || view.list);
  const isShown = Boolean(view.noteId ? openedNote : list);
  useEffect(() => {
    if (isOpen && !isShown && wasShownRef.current) back();
    wasShownRef.current = isShown;
  }, [isOpen, isShown, back]);

  const trash = (note: NoteDocument) => {
    actions.patchNote(note.id, { archived: true });
    setTrashed(note);
    if (view.noteId === note.id) back();
  };

  useEffect(() => {
    if (!trashed) return;
    const timer = setTimeout(() => setTrashed(null), 5000);
    return () => clearTimeout(timer);
  }, [trashed]);

  const undoTrash = () => {
    if (trashed) actions.patchNote(trashed.id, { archived: false });
    setTrashed(null);
  };

  const toast = trashed ? 'Moved to trash.' : notes.toast;
  // The model can only undo a delete, so other messages get no Undo button.
  const undo = trashed ? undoTrash : toast.includes('Undo') ? notes.undo : null;

  return (
    <main className={styles.mobileNotes}>
      <div className={clsx(styles.layer, isOpen && isShown && styles.covered)} inert={isOpen && isShown}>
        <HomeScreen
          notes={notes}
          active={!view.noteId}
          onOpenList={openList}
          onOpenNote={openNote}
          onNoteOptions={setOptionsFor}
          onCreate={create}
        />
      </div>

      {list && (
        <div
          key={`${list.filter}-${list.notebookId}`}
          className={clsx(styles.layer, styles.slideIn, openedNote && styles.covered)}
          inert={Boolean(openedNote)}
        >
          <ListScreen
            notes={notes}
            list={list}
            isNew={list.notebookId !== null && list.notebookId === newNotebookId}
            onBack={back}
            onOpenList={openList}
            onOpenNote={openNote}
            onNoteOptions={setOptionsFor}
            onCreate={create}
          />
        </div>
      )}

      {openedNote && (
        <div key={openedNote.id} className={clsx(styles.layer, styles.slideIn)}>
          <CanvasScreen notes={notes} note={openedNote} onBack={back} onOptions={() => setOptionsFor(openedNote.id)} />
        </div>
      )}

      {optionsNote && (
        <NoteSheet note={optionsNote} actions={actions} onTrash={trash} onClose={() => setOptionsFor(null)} />
      )}

      {toast && (
        <div className={styles.toast} role="status">
          {toast.replace(' Undo available.', '')}
          {undo && (
            <button type="button" onClick={undo}>
              Undo
            </button>
          )}
        </div>
      )}
    </main>
  );
}
