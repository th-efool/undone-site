'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { canvasRepository } from '@/src/modules/notes/client/notes/repositories/canvas.repository';
import type { NoteDocument } from '@/src/modules/notes/client/notes/models/notes.models';
import type { SceneElement } from './components/NotePreview';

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

/** Reads the saved drawing of a canvas note for its thumbnail. Re-reads each time `active` turns on. */
export function useCanvasPreview(note: NoteDocument | undefined, active: boolean, userId: string | null) {
  const id = note?.contentType === 'canvas' ? note.id : null;
  const [loaded, setLoaded] = useState<{ id: string; savedAt: string; elements: SceneElement[] } | null>(null);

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
  }, [id, active, userId]);

  return loaded?.id === id ? loaded : NO_PREVIEW;
}

/**
 * Where the user is inside Notes. `list` is the open notebook or collection, `noteId` the open
 * note. Kept in the browser history entry so the phone's back button walks the same path.
 */
export interface NotesView {
  list: { filter: 'notebook' | 'favorites' | 'shared' | 'archived'; notebookId: string | null } | null;
  noteId: string | null;
}

export type NotesList = NonNullable<NotesView['list']>;

const HOME: NotesView = { list: null, noteId: null };

export function useNotesView() {
  const [view, setView] = useState<NotesView>(HOME);

  useEffect(() => {
    const read = () => setView((window.history.state?.notesView as NotesView | undefined) ?? HOME);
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
