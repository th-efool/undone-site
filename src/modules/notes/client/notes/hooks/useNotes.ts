'use client';

import { useFailureToast } from '@/src/client/hooks/useFailureToast';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { countLabel, notebookTone, timeAgo, uniqueTitleInNotebook } from '../notes.utils';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { filterNotes, toNotebookItems } from '../adapters/notes.adapter';
import { DEFAULT_BOARD_COLUMNS } from '../adapters/kanban.adapter';
import { pickNextNoteBackground } from '@undone/notes-board/surfaces';
import type { CanvasDocument } from '../models/canvas.models';
import type {
  NoteDocument,
  NotesFilter,
  NotesSort,
  NotesStateEntity,
} from '../models/notes.models';
import { canvasRepository } from '../repositories/canvas.repository';
import { notesRepository } from '../repositories/notes.repository';
import { useNoteSharing } from '../../sharing/noteSharing';

const stamp = () => new Date().toISOString();
const id = (p: string) => `${p}-${Date.now()}-${Math.random().toString(16).slice(2)}`;

/** Drawings live outside the notes state, so they are read before a delete removes them. */
const readDrawings = (notes: NoteDocument[], userId: string | null): Promise<(CanvasDocument | null)[]> => {
  canvasRepository.setActiveUserId(userId ?? 'local-user');
  return Promise.all(
    notes
      .filter((note) => note.contentType === 'canvas')
      .map((note) => canvasRepository.load(note.id).catch(() => null)),
  );
};

function useSafeSession() {
  try {
    return useSession();
  } catch {
    return { data: null, status: 'unauthenticated' as const };
  }
}

export type NotesSyncStatus = 'saved' | 'saving' | 'offline' | 'error';

export function useNotes() {
  const { data: session, status: sessionStatus } = useSafeSession();
  const userId = session?.user?.id ?? null;
  // Everybody shares the guest account, so it never syncs anywhere.
  const guest = isSharedGuestAccount(session?.user);
  // Wait for the session before touching storage so a signed-in user's edits are never
  // written to the anonymous 'local-user' workspace first (U17).
  const sessionReady = sessionStatus !== 'loading';
  useNoteSharing(userId);
  const [state, setState] = useState<NotesStateEntity | null>(() => notesRepository.getInitialState(userId));
  const [hasLoadedRemote, setHasLoadedRemote] = useState(false);
  const [syncStatus, setSyncStatus] = useState<NotesSyncStatus>('saved');
  useFailureToast(syncStatus === 'error' ? 'notes-save' : null, 'Could not save these notes. Keep this tab open and retain your edits.', 'NotesSave');
  const [notebookQuery, setNotebookQuery] = useState('');
  const [noteQuery, setNoteQuery] = useState('');
  const [toast, setToast] = useState('');
  const [lastDeleted, setLastDeleted] = useState<{
    notes: NoteDocument[];
    notebooks: NotesStateEntity['notebooks'];
    drawings: Promise<(CanvasDocument | null)[]>;
  } | null>(null);
  // The state as last loaded from or saved to IndexedDB. Saves persist only the difference
  // from it, and dirtiness is a reference check instead of serializing the workspace (U2).
  const baselineRef = useRef<NotesStateEntity | null>(state);
  /** Runs the save that is still waiting for its delay, if any. */
  const pendingSaveRef = useRef<(() => Promise<void>) | null>(null);
  const [prevUserId, setPrevUserId] = useState(userId);
  if (prevUserId !== userId) {
    setPrevUserId(userId);
    const initial = notesRepository.getInitialState(userId);
    setState(initial);
    baselineRef.current = initial;
    setHasLoadedRemote(false);
  }

  const reload = useCallback(() => {
    return notesRepository.load(userId).then((loaded) => {
      baselineRef.current = loaded;
      setState((current) => current && {
        ...loaded,
        // Keep this tab's selection and view preferences.
        selectedNotebookId: current.selectedNotebookId ?? loaded.selectedNotebookId,
        selectedNoteId: current.selectedNoteId ?? loaded.selectedNoteId,
        notebookSort: current.notebookSort,
        noteSort: current.noteSort,
        filter: current.filter,
      });
    });
  }, [userId]);

  const bringOver = useCallback(async () => {
    if (!userId) return;
    await pendingSaveRef.current?.();
    await notesRepository.bringOver(userId);
    await reload();
  }, [userId, reload]);

  useEffect(() => {
    if (!sessionReady) return;
    let active = true;
    notesRepository.load(userId).then((loaded) => {
      if (!active) return;
      baselineRef.current = loaded;
      setState(loaded);
      setHasLoadedRemote(true);
      setSyncStatus('saved');
    }).catch(() => { if (active) setSyncStatus('error'); });
    return () => {
      active = false;
    };
  }, [userId, sessionReady]);

  useEffect(() => {
    pendingSaveRef.current = null;
    if (!state || !hasLoadedRemote) return;
    const base = baselineRef.current;
    if (base && base.notes === state.notes && base.notebooks === state.notebooks) {
      setSyncStatus((status) => (status === 'saving' ? 'saved' : status)); // Put back before it was saved.
      return;
    }
    setSyncStatus('saving');
    const save = async () => {
      clearTimeout(t);
      pendingSaveRef.current = null;
      baselineRef.current = state;
      try {
        const res = await notesRepository.save(state, userId, base);
        if (!res.localSaved) baselineRef.current = base; // retry the same diff next time
        setSyncStatus(res.localSaved ? 'saved' : 'error');
      } catch {
        baselineRef.current = base;
        setSyncStatus('error');
      }
    };
    const t = setTimeout(save, 1000);
    pendingSaveRef.current = save;
    return () => clearTimeout(t);
  }, [state, hasLoadedRemote, userId]);

  // Work that rewrites a stored board asks for the last edit first.
  useEffect(() => canvasRepository.registerEditor('the-list-of-notes', async () => { await pendingSaveRef.current?.(); }), []);

  // Leaving Notes, or putting the browser in the background, saves the last edit right away.
  useEffect(() => {
    const flush = () => void pendingSaveRef.current?.();
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);

  // Another tab (or a sync pull) changed the workspace: re-read it when this tab has no
  // unsaved edits, so this tab never keeps editing an outdated copy (S1).
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(() => {
    if (!sessionReady || !hasLoadedRemote) return;
    return notesRepository.onExternalChange(userId, () => {
      const current = stateRef.current;
      const base = baselineRef.current;
      const hasUnsavedEdits = Boolean(
        current && base && (current.notes !== base.notes || current.notebooks !== base.notebooks),
      );
      const saved = hasUnsavedEdits ? pendingSaveRef.current?.() : null;
      void Promise.resolve(saved).then(reload).catch(() => undefined);
    });
  }, [userId, sessionReady, hasLoadedRemote, reload]);

  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(''), 2800);
      return () => clearTimeout(t);
    }
  }, [toast]);

  const update = useCallback(
    (fn: (s: NotesStateEntity) => NotesStateEntity) => {
      setState((s) => (s ? fn(s) : s));
    },
    [],
  );

  const updateViewPreference = useCallback(
    (fn: (s: NotesStateEntity) => NotesStateEntity) => {
      setState((s) => (s ? fn(s) : s));
    },
    [],
  );

  const data = useMemo(
    () =>
      state
        ? {
            notebooks: toNotebookItems(state, notebookQuery, noteQuery),
            notes: filterNotes(state, noteQuery),
            selectedNotebook:
              state.notebooks.find((n) => n.id === state.selectedNotebookId) ?? null,
            selectedNote: state.notes.find((n) => n.id === state.selectedNoteId) ?? null,
          }
        : null,
    [state, notebookQuery, noteQuery],
  );

  const undo = useCallback(async () => {
    if (!lastDeleted) return;
    const { notebooks, notes, drawings } = lastDeleted;
    setLastDeleted(null);
    // Drawings first: a note saved without one would come back blank.
    for (const doc of await drawings) {
      const note = notes.find((item) => item.id === doc?.noteId);
      if (doc && note) await canvasRepository.copyTo(doc, note.id, note).catch(() => setSyncStatus('error'));
    }
    setToast('Restored.');
    update((s) => ({ ...s, notebooks: [...s.notebooks, ...notebooks], notes: [...s.notes, ...notes] }));
  }, [update, lastDeleted]);

  const actions = useMemo(() => ({
    selectNotebook: (notebookId: string) =>
      updateViewPreference((s) => ({
        ...s,
        selectedNotebookId: notebookId,
        selectedNoteId:
          s.selectedNoteId &&
          s.notes.some((n) => n.id === s.selectedNoteId && n.notebookId === notebookId && !n.archived)
            ? s.selectedNoteId
            : (s.notes.find((n) => n.notebookId === notebookId && !n.archived)?.id ?? null),
      })),
    createNotebook: () =>
      update((s) => {
        const title = uniqueTitleInNotebook(
          'Untitled Notebook',
          s.notebooks.filter((n) => !n.archived).map((n) => n.title),
        );
        const book = {
          id: id('nb'),
          title,
          description: 'New thinking space',
          color: '#4f46e5',
          icon: '📝',
          favorite: false,
          archived: false,
          collapsed: false,
          createdAt: stamp(),
          updatedAt: stamp(),
          order: s.notebooks.length,
        };
        return {
          ...s,
          notebooks: [...s.notebooks, book],
          selectedNotebookId: book.id,
          selectedNoteId: null,
        };
      }),
    patchNotebook: (notebookId: string, patch: Partial<NotesStateEntity['notebooks'][number]>) =>
      update((s) => {
        let nextPatch = patch;
        if (patch.title !== undefined) {
          const siblingTitles = s.notebooks
            .filter((n) => n.id !== notebookId && !n.archived)
            .map((n) => n.title);
          const unique = uniqueTitleInNotebook(patch.title, siblingTitles);
          if (unique !== patch.title.trim()) setToast(`Renamed to “${unique}” to avoid duplicates.`);
          nextPatch = { ...patch, title: unique };
        }
        return {
          ...s,
          notebooks: s.notebooks.map((n) =>
            n.id === notebookId ? { ...n, ...nextPatch, updatedAt: stamp() } : n,
          ),
        };
      }),
    duplicateNotebook: (notebookId: string) =>
      update((s) => {
        const b = s.notebooks.find((n) => n.id === notebookId);
        if (!b) return s;
        const newId = id('nb');
        const bookTitle = uniqueTitleInNotebook(
          `${b.title} copy`,
          s.notebooks.filter((n) => !n.archived).map((n) => n.title),
        );
        const notes = s.notes
          .filter((n) => n.notebookId === notebookId)
          .map((n, i) => ({
            ...n,
            id: id('note'),
            notebookId: newId,
            title: n.title,
            order: i,
            createdAt: stamp(),
            updatedAt: stamp(),
          }));
        return {
          ...s,
          notebooks: [
            ...s.notebooks,
            {
              ...b,
              id: newId,
              title: bookTitle,
              order: s.notebooks.length,
              createdAt: stamp(),
              updatedAt: stamp(),
            },
          ],
          notes: [...s.notes, ...notes],
        };
      }),
    deleteNotebook: (notebookId: string, confirmed = false) =>
      update((s) => {
        if (!confirmed && !confirm('Delete this notebook and its notes?')) return s;
        const deletedBooks = s.notebooks.filter((n) => n.id === notebookId);
        const deletedNotes = s.notes.filter((n) => n.notebookId === notebookId);
        setLastDeleted({ notebooks: deletedBooks, notes: deletedNotes, drawings: readDrawings(deletedNotes, userId) });
        setToast('Notebook deleted. Undo available.');
        const notebooks = s.notebooks.filter((n) => n.id !== notebookId);
        return {
          ...s,
          notebooks,
          notes: s.notes.filter((n) => n.notebookId !== notebookId),
          selectedNotebookId: notebooks[0]?.id ?? null,
          selectedNoteId: s.notes.find((n) => n.notebookId === notebooks[0]?.id)?.id ?? null,
        };
      }),
    createNote: (notebookId?: string | null, options?: { title?: string, contentType?: 'canvas' | 'kanban', id?: string, /** Stays where the person is. */ quiet?: boolean }) =>
      update((s) => {
        const targetNbId = notebookId || s.selectedNotebookId;
        if (!targetNbId) return s;
        const isKanban = (options?.contentType || 'canvas') === 'kanban';
        const notebook = s.notebooks.find((nb) => nb.id === targetNbId);
        const siblingBgs = s.notes
          .filter((n) => n.notebookId === targetNbId && !n.archived)
          .map((n) => n.kanbanBoard?.background);
        const pickedBg = pickNextNoteBackground(notebook?.noteStyle, siblingBgs);
        const defaultGrid = notebook?.noteStyle?.defaultGrid;
        const defaultTitle = isKanban ? 'Untitled Board' : 'Untitled Note';
        const siblingTitles = s.notes
          .filter((n) => n.notebookId === targetNbId && !n.archived)
          .map((n) => n.title);
        const title = uniqueTitleInNotebook(options?.title || defaultTitle, siblingTitles);
        const note = {
          id: options?.id ?? id('note'),
          notebookId: targetNbId,
          title,
          tags: [],
          favorite: false,
          archived: false,
          createdAt: stamp(),
          updatedAt: stamp(),
          order: s.notes.filter((n) => n.notebookId === targetNbId).length,
          contentType: (options?.contentType || 'canvas') as 'canvas' | 'kanban',
          ownerId: null,
          linkedConceptIds: [],
          linkedResourceIds: [],
          learningPathId: null,
          revision: null,
          ...(isKanban
            ? {
                kanbanColumns: DEFAULT_BOARD_COLUMNS.map((col) => ({ ...col })),
                kanbanCards: [],
                kanbanBoard: {
                  background: pickedBg,
                  ...(defaultGrid && defaultGrid !== 'none' ? { grid: defaultGrid } : {}),
                },
              }
            : {}),
        };
        return {
          ...s,
          notes: [...s.notes, note],
          ...(!options?.quiet && { selectedNotebookId: targetNbId, selectedNoteId: note.id }),
        };
      }),
    patchNote: (noteId: string, patch: Partial<NoteDocument>) =>
      update((s) => {
        if (Object.keys(patch).length === 0) return s;
        const current = s.notes.find((n) => n.id === noteId);
        if (!current) return s;
        let nextPatch = patch;
        if (patch.title !== undefined && !current.archived) {
          const siblingTitles = s.notes
            .filter((n) => n.notebookId === current.notebookId && n.id !== noteId && !n.archived)
            .map((n) => n.title);
          const unique = uniqueTitleInNotebook(patch.title, siblingTitles);
          if (unique !== patch.title.trim()) setToast(`Renamed to “${unique}” to avoid duplicates.`);
          nextPatch = { ...patch, title: unique };
        }
        return {
          ...s,
          notes: s.notes.map((n) => (n.id === noteId ? { ...n, ...nextPatch, updatedAt: stamp() } : n)),
        };
      }),
    duplicateNote: (noteId: string) => {
      const copyId = id('note');
      let copyTitle = '';
      update((s) => {
        const n = s.notes.find((x) => x.id === noteId);
        if (!n) return s;
        const siblingTitles = s.notes
          .filter((x) => x.notebookId === n.notebookId && !x.archived)
          .map((x) => x.title);
        copyTitle = uniqueTitleInNotebook(`${n.title} copy`, siblingTitles);
        return {
          ...s,
          notes: [
            ...s.notes,
            {
              ...n,
              id: copyId,
              title: copyTitle,
              order: s.notes.length,
              createdAt: stamp(),
              updatedAt: stamp(),
            },
          ],
        };
      });
      const source = stateRef.current?.notes.find((n) => n.id === noteId);
      if (source?.contentType !== 'canvas') return;
      void readDrawings([source], userId)
        .then(([doc]) => doc && canvasRepository.copyTo(doc, copyId, { title: copyTitle || `${source.title} copy`, notebookId: source.notebookId }))
        .catch(() => setSyncStatus('error'));
    },
    deleteNote: (noteId: string, confirmed = false) =>
      update((s) => {
        if (!confirmed && !confirm('Delete this note?')) return s;
        const deleted = s.notes.filter((n) => n.id === noteId);
        setLastDeleted({ notebooks: [], notes: deleted, drawings: readDrawings(deleted, userId) });
        setToast('Note deleted. Undo available.');
        const notes = s.notes.filter((n) => n.id !== noteId);
        return {
          ...s,
          notes,
          selectedNoteId: notes.find((n) => n.notebookId === s.selectedNotebookId)?.id ?? null,
        };
      }),
    moveNotebook: (from: string, to: string) =>
      update((s) => reorder(s, 'notebooks', from, to)),
    moveNote: (noteId: string, notebookId: string) =>
      update((s) => {
        const moving = s.notes.find((n) => n.id === noteId);
        if (!moving) return s;
        const siblingTitles = s.notes
          .filter((n) => n.notebookId === notebookId && n.id !== noteId && !n.archived)
          .map((n) => n.title);
        const title = uniqueTitleInNotebook(moving.title, siblingTitles);
        return {
          ...s,
          notes: s.notes.map((n) =>
            n.id === noteId
              ? {
                  ...n,
                  notebookId,
                  title,
                  order: s.notes.filter((x) => x.notebookId === notebookId).length,
                  updatedAt: stamp(),
                }
              : n,
          ),
          selectedNotebookId: notebookId,
          selectedNoteId: noteId,
        };
      }),
    archiveNotebook: (notebookId: string, confirmed = false) =>
      update((s) => {
        const book = s.notebooks.find((n) => n.id === notebookId);
        if (!book) return s;
        if (
          !book.archived &&
          !confirmed &&
          !confirm(`Archive notebook "${book.title}" and hide it from normal lists?`)
        )
          return s;
        const archived = !book.archived;
        const notebooks = s.notebooks.map((n) =>
          n.id === notebookId ? { ...n, archived, updatedAt: stamp() } : n,
        );
        const notes = s.notes.map((n) =>
          n.notebookId === notebookId ? { ...n, archived, updatedAt: stamp() } : n,
        );
        const nextNotebookId =
          archived && s.selectedNotebookId === notebookId
            ? (notebooks.find((n) => !n.archived)?.id ?? notebookId)
            : s.selectedNotebookId;
        const nextNoteId =
          archived && s.selectedNotebookId === notebookId
            ? (notes.find((n) => n.notebookId === nextNotebookId && !n.archived)?.id ?? null)
            : s.selectedNoteId;
        setToast(archived ? 'Notebook moved to trash.' : 'Notebook restored.');
        return {
          ...s,
          notebooks,
          notes,
          selectedNotebookId: nextNotebookId,
          selectedNoteId: nextNoteId,
        };
      }),
    archiveNote: (noteId: string) =>
      update((s) => {
        const note = s.notes.find((n) => n.id === noteId);
        if (!note) return s;
        if (!note.archived && !confirm(`Archive note "${note.title}"?`)) return s;
        const archived = !note.archived;
        const notes = s.notes.map((n) =>
          n.id === noteId ? { ...n, archived, updatedAt: stamp() } : n,
        );
        setToast(archived ? 'Note archived.' : 'Note restored.');
        return {
          ...s,
          notes,
          selectedNoteId:
            archived && s.selectedNoteId === noteId
              ? (notes.find((n) => n.notebookId === s.selectedNotebookId && !n.archived)?.id ?? null)
              : s.selectedNoteId,
        };
      }),
    selectNote: (id: string) => updateViewPreference((s) => {
      const note = s.notes.find(n => n.id === id);
      if (note && note.notebookId !== s.selectedNotebookId) {
        return { ...s, selectedNoteId: id, selectedNotebookId: note.notebookId };
      }
      return { ...s, selectedNoteId: id };
    }),
    setNotebookSort: (sort: NotesSort) => updateViewPreference((s) => ({ ...s, notebookSort: sort })),
    setNoteSort: (sort: NotesSort) => updateViewPreference((s) => ({ ...s, noteSort: sort })),
    setFilter: (filter: NotesFilter) => updateViewPreference((s) => ({ ...s, filter })),
  }), [update, updateViewPreference, userId]);

  return {
    userId,
    guest,
    sessionReady,
    state,
    data,
    notebookQuery,
    setNotebookQuery,
    noteQuery,
    setNoteQuery,
    toast,
    setToast,
    undo,
    bringOver,
    syncStatus,
    actions,
  };
}

export type UseNotesResult = ReturnType<typeof useNotes>;

function reorder(s: NotesStateEntity, key: 'notebooks', fromId: string, toId: string) {
  const arr = [...s[key]];
  const from = arr.findIndex((x) => x.id === fromId);
  const to = arr.findIndex((x) => x.id === toId);
  if (from < 0 || to < 0) return s;
  const [item] = arr.splice(from, 1);
  arr.splice(to, 0, item);
  return { ...s, [key]: arr.map((x, order) => ({ ...x, order })) };
}
