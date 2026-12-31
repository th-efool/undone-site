import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { CanvasSceneData, FindablePage, PageLink } from '@undone/notes-board/canvas';
import { pickNextNoteBackground } from '@undone/notes-board/surfaces';
import { useUnifiedTasks } from '@/src/client/hooks/useUnifiedTasks';
import { LocalWorkspace } from '../../personal-workspace/local/facade';
import type { NoteDocument } from '../models/notes.models';
import { readPdf } from '../readPdf';
import { findWords, readPicture } from '../readPicture';
import { canvasRepository } from '../repositories/canvas.repository';
import { tasksStorageAdapter } from '@/src/client/repositories/tasksStorageAdapter';
import { focusTimer } from '../tasks/focusTimer';
import { takePageTasks, ticksFor } from '../tasks/pageTasks';
import type { UseNotesResult } from './useNotes';

const FIND_IN = 80;

/** The note on a page that a link pointed at. It is shown once, when that page opens. */
let wanted: { page: string; tile: string } | null | undefined;
const takeWanted = (page: string): string | null => {
  if (wanted === undefined) {
    const address = new URLSearchParams(window.location.search);
    const [note, tile] = [address.get('note'), address.get('at')];
    wanted = note && tile ? { page: note, tile } : null;
  }
  if (wanted?.page !== page) return null;
  const { tile } = wanted;
  wanted = null;
  return tile;
};

const addressOf = (page: string, tile?: string) =>
  `${window.location.origin}/notes?note=${encodeURIComponent(page)}${tile ? `&at=${encodeURIComponent(tile)}` : ''}`;

/** What an open page gets from the app around it: its name, the task list, and the other notes to find things in and link to. */
export function useNotePage(
  note: NoteDocument | undefined,
  { state, userId, actions }: UseNotesResult,
  openNote: (id: string) => void,
  toolbar?: HTMLElement | null,
  onOpenNotebookStyle?: () => void,
): PageLink {
  const { tasks } = useUnifiedTasks();
  const notes = state?.notes;
  const notebook = state?.notebooks.find((one) => one.id === note?.notebookId);
  const examOn = notebook?.examOn ?? null;
  const noteId = note?.id ?? '';
  const owner = userId ?? null;
  const latest = useRef({ notes, note, notebook, openNote });
  useEffect(() => {
    latest.current = { notes, note, notebook, openNote };
  });

  const ticks = JSON.stringify([...ticksFor(noteId, tasks)]);
  const tasksDone = useMemo(() => new Map(JSON.parse(ticks) as [string, boolean | string][]), [ticks]);

  const onTasks = useCallback<NonNullable<PageLink['onTasks']>>((found) => takePageTasks(noteId, found, owner), [noteId, owner]);

  const focusOn = useCallback<NonNullable<PageLink['focusOn']>>((title, minutes) => {
    const id = `page:${noteId}:${title.toLowerCase()}`;
    focusTimer.start(tasksStorageAdapter.getTasks(owner).find((task) => task.id === id) ?? { id, title, minutes: minutes ?? undefined });
  }, [noteId, owner]);

  const between = useMemo(() => {
    const others = () =>
      (latest.current.notes ?? [])
        .filter((other) => other.id !== noteId && !other.archived)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    /** Pages made a moment ago, before the note list has them. */
    const made = new Map<string, { title: string; notebookId: string }>();
    return {
      otherPages: async (): Promise<FindablePage[]> => {
        const repository = LocalWorkspace.getLocalWorkspace(owner ?? 'local-user').getRepository();
        return Promise.all(others().slice(0, FIND_IN).map(async (other): Promise<FindablePage> => {
          const name = other.title || 'Untitled Note';
          const near = other.notebookId === latest.current.note?.notebookId;
          if (other.contentType === 'kanban') {
            const text = (other.kanbanCards ?? [])
              .filter((card) => !card.archivedAt)
              .map((card) => [card.label || card.title, card.description].filter(Boolean).join('\n'))
              .join('\n');
            return { id: other.id, name, near, text };
          }
          const record = await repository.getNote(other.id).catch(() => null);
          return record?.contentType === 'canvas' ? { id: other.id, name, near, scene: { files: {}, ...record.canvasData } as unknown as FindablePage['scene'] } : { id: other.id, name, text: '' };
        }));
      },
      pages: () => others().map((other) => ({ id: other.id, name: other.title || 'Untitled Note', fixed: other.contentType !== 'canvas' || Boolean(other.capture) })),
      newPage: async (title: string) => {
        const notebookId = latest.current.note?.notebookId;
        if (!notebookId) throw new Error('No notebook to put it in');
        const id = `note-${Date.now()}-${Math.random().toString(16).slice(2)}`;
        made.set(id, { title, notebookId });
        actions.createNote(notebookId, { id, title, contentType: 'canvas', quiet: true });
        return id;
      },
      readPage: async (id: string): Promise<CanvasSceneData | null> => {
        canvasRepository.setActiveUserId(owner ?? 'local-user');
        const saved = await canvasRepository.load(id);
        return saved ? (JSON.parse(saved.scene) as CanvasSceneData) : null;
      },
      writePage: async (id: string, scene: CanvasSceneData) => {
        const meta = latest.current.notes?.find((other) => other.id === id) ?? made.get(id);
        if (!meta) throw new Error('That page is gone');
        canvasRepository.setActiveUserId(owner ?? 'local-user');
        const at = new Date().toISOString();
        await canvasRepository.copyTo({ noteId: id, scene: JSON.stringify(scene), schemaVersion: 1, savedAt: at }, id, { title: meta.title, notebookId: meta.notebookId });
      },
      address: (tile?: string) => addressOf(noteId, tile),
      goTo: () => takeWanted(noteId),
      openPage: (id: string, tile?: string) => {
        wanted = tile ? { page: id, tile } : null;
        latest.current.openNote(id);
      },
    };
  }, [noteId, owner, actions]);

  const defaultPage = useMemo(() => {
    if (!note) return undefined;
    const siblingBgs = (notes ?? [])
      .filter((other) => other.notebookId === note.notebookId && other.id !== note.id && !other.archived)
      .map((other) => other.kanbanBoard?.background);
    return {
      background: pickNextNoteBackground(notebook?.noteStyle, siblingBgs),
      gridStyle: notebook?.noteStyle?.defaultGrid,
      gridSize: notebook?.noteStyle?.defaultGridSize,
    };
  }, [note, notes, notebook?.noteStyle]);

  return useMemo(
    // eslint-disable-next-line react-hooks/refs -- `between` holds functions that read the ref when they are called, never while rendering.
    () => ({
      name: note?.title,
      onTasks,
      focusOn,
      tasksDone,
      readPicture,
      findWords,
      readPdf,
      examOn,
      toolbar,
      notebookStyle: () => latest.current.notebook?.noteStyle,
      onOpenNotebookStyle,
      defaultPage,
      ...between,
    }),
    [note?.title, examOn, onTasks, focusOn, tasksDone, between, toolbar, onOpenNotebookStyle, defaultPage],
  );
}
