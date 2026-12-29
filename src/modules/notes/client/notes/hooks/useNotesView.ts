'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { UseNotesResult } from './useNotes';
import { canvasRepository } from '../repositories/canvas.repository';
import { notesRepository } from '../repositories/notes.repository';
import type { NoteDocument } from '../models/notes.models';
import type { SceneElement } from '../components/NotePreview/NotePreview';

const subscribeOnline = (notify: () => void) => {
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
  return () => {
    window.removeEventListener('online', notify);
    window.removeEventListener('offline', notify);
  };
};

export const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

const NO_PREVIEW = { savedAt: '', elements: [] as SceneElement[] };

/** Reads the saved drawing of a canvas note for its thumbnail. Re-reads each time `active` turns on, and when something else wrote to the notes. */
export function useCanvasPreview(note: NoteDocument | undefined, active: boolean, userId: string | null) {
  const id = note?.contentType === 'canvas' ? note.id : null;
  const [loaded, setLoaded] = useState<{ id: string; savedAt: string; elements: SceneElement[] } | null>(null);

  const [changes, setChanges] = useState(0);
  useEffect(() => {
    if (!id || !active) return;
    return notesRepository.onExternalChange(userId, () => setChanges((n) => n + 1));
  }, [id, active, userId]);

  useEffect(() => {
    if (!id || !active) return;
    let current = true;
    canvasRepository.setActiveUserId(userId ?? 'local-user');
    canvasRepository
      .load(id)
      .then((doc) => {
        if (!current || !doc) return;
        const elements = (JSON.parse(doc.scene).elements ?? []) as SceneElement[];
        setLoaded({ id, savedAt: doc.savedAt, elements: elements.filter((e) => !e.isDeleted).slice(0, 400) });
      })
      .catch(() => undefined); // A thumbnail is optional: the card falls back to blank paper.
    return () => {
      current = false;
    };
  }, [id, active, userId, changes]);

  return loaded?.id === id ? loaded : NO_PREVIEW;
}

/**
 * Where the user is inside Notes. `list` is the open notebook or collection, `noteId` the open
 * note. Kept in the browser history entry so the phone's back button walks the same path.
 */
export interface NotesView {
  list: { filter: 'notebook' | 'favorites' | 'archived' | 'away'; notebookId: string | null } | null;
  noteId: string | null;
  /** Phones only: the task list, under an open note. */
  tasks?: boolean;
}

export type NotesList = NonNullable<NotesView['list']>;

const HOME: NotesView = { list: null, noteId: null };

export function useNotesView() {
  const [view, setView] = useState<NotesView>(HOME);

  useEffect(() => {
    const read = () => {
      const saved = window.history.state?.notesView as NotesView | undefined;
      // `/notes?note=<id>` opens that note.
      const linked = new URLSearchParams(window.location.search).get('note');
      // A tab left on the removed "Shared" list keeps it in its history: open the start page instead.
      setView(saved && (saved.list?.filter as string) !== 'shared' ? saved : linked ? { list: null, noteId: linked } : HOME);
    };
    read();
    window.addEventListener('popstate', read);
    return () => window.removeEventListener('popstate', read);
  }, []);

  const open = useCallback((next: NotesView) => {
    window.history.pushState({ notesView: next }, '');
    setView(next);
  }, []);

  const back = useCallback(() => window.history.back(), []);

  return { view, open, back };
}

export type CreateKind = 'canvas' | 'kanban' | 'notebook';

/** Creates an item, then hands over its id. The notes model makes the id, so it is known once selected. */
export function useCreateItem(
  { state, actions }: UseNotesResult,
  onCreated: (kind: 'note' | 'notebook', id: string) => void,
) {
  const pendingRef = useRef<{ kind: 'note' | 'notebook'; before: string | null } | null>(null);
  const selectedNotebookId = state?.selectedNotebookId ?? null;
  const selectedNoteId = state?.selectedNoteId ?? null;

  useEffect(() => {
    const pending = pendingRef.current;
    const id = pending?.kind === 'notebook' ? selectedNotebookId : selectedNoteId;
    if (!pending || !id || id === pending.before) return;
    pendingRef.current = null;
    onCreated(pending.kind, id);
  }, [selectedNotebookId, selectedNoteId, onCreated]);

  return (kind: CreateKind, notebookId?: string) => {
    if (kind === 'notebook') {
      pendingRef.current = { kind, before: selectedNotebookId };
      actions.createNotebook();
      return;
    }
    pendingRef.current = { kind: 'note', before: selectedNoteId };
    if (!notebookId) actions.createNotebook();
    actions.createNote(notebookId, {
      title: kind === 'kanban' ? 'Untitled Board' : 'Untitled Note',
      contentType: kind,
    });
  };
}
