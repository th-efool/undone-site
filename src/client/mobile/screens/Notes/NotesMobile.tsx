'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import type { UseNotesResult } from '@/src/modules/notes/client/notes/hooks/useNotes';
import type { NoteDocument } from '@/src/modules/notes/client/notes/models/notes.models';
import { useArranged } from '@/src/modules/notes/client/notes/hooks/useArranged';
import { useTaskLife } from '@/src/modules/notes/client/notes/tasks/useTaskLife';
import { FocusPill } from '@/src/modules/notes/client/notes/desktop/FocusPill';
import { TasksPanel } from '@/src/modules/notes/client/notes/desktop/TasksPanel';
import { NoteSheet } from './components/ItemSheets';
import { useCreateItem, useNotesView, type NotesList } from '@/src/modules/notes/client/notes/hooks/useNotesView';
import { CanvasScreen } from './screens/CanvasScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ListScreen } from './screens/ListScreen';
import styles from './NotesMobile.module.css';

interface NotesMobileProps {
  model: UseNotesResult;
}

/**
 * Stacked layers: notebooks, a list or the tasks, a note. A covered layer stays mounted, so its scroll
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

  // From a note, too: Back then returns to it.
  const openTasks = () => {
    if (!view.tasks || view.noteId) open({ list: null, noteId: null, tasks: true });
  };

  const create = useCreateItem(
    notes,
    useCallback(
      (kind, id) => {
        if (kind === 'note') {
          openNote(id);
          return;
        }
        setNewNotebookId(id);
        openList({ filter: 'notebook', notebookId: id });
      },
      [openList, openNote],
    ),
  );

  // The open note or notebook was deleted, here or in another tab: step out of it.
  const wasShownRef = useRef(false);
  const isOpen = Boolean(view.noteId || view.list || view.tasks);
  const isShown = Boolean(view.noteId ? openedNote : list || view.tasks);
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

  const arranged = useArranged();
  useTaskLife(notes.userId);
  const undoTrash = () => {
    if (trashed) actions.patchNote(trashed.id, { archived: false });
    setTrashed(null);
  };

  const toast = trashed ? 'Moved to trash.' : arranged.text || notes.toast;
  // The model can only undo a delete, so other messages get no Undo button.
  const undo = trashed ? undoTrash : arranged.text ? arranged.undo : toast.includes('Undo') ? notes.undo : null;

  return (
    <main className={styles.mobileNotes}>
      <div className={clsx(styles.layer, isOpen && isShown && styles.covered)} inert={isOpen && isShown}>
        <HomeScreen
          notes={notes}
          active={!view.noteId}
          onOpenTasks={openTasks}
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
            onArranged={arranged.show}
          />
        </div>
      )}

      {view.tasks && (
        <div className={clsx(styles.layer, styles.slideIn, openedNote && styles.covered)} inert={Boolean(openedNote)}>
          <TasksPanel phone onOpenNote={openNote} onClose={back} />
        </div>
      )}

      {!openedNote && <FocusPill phone="float" onOpen={openTasks} />}

      {openedNote && (
        <div key={openedNote.id} className={clsx(styles.layer, styles.slideIn)}>
          <CanvasScreen notes={notes} note={openedNote} onBack={back} onOptions={() => setOptionsFor(openedNote.id)} onOpenNote={openNote} onOpenTasks={openTasks} />
        </div>
      )}

      {optionsNote && (
        <NoteSheet
          note={optionsNote}
          userId={notes.userId}
          actions={actions}
          onMessage={notes.setToast}
          onArranged={arranged.show}
          onTrash={trash}
          onClose={() => setOptionsFor(null)}
        />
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
