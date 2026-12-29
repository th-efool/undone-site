import { useCallback, useMemo } from 'react';
import type { FindablePage, PageLink } from '@undone/notes-board/canvas';
import { useUnifiedTasks } from '@/src/client/hooks/useUnifiedTasks';
import { LocalWorkspace } from '../../personal-workspace/local/facade';
import type { NoteDocument } from '../models/notes.models';
import { readPicture } from '../readPicture';
import { takePageTasks, ticksFor } from '../tasks/pageTasks';

const FIND_IN = 80;

/** What an open page gets from the app around it: its name, the task list, and the other notes to find things in. */
export function useNotePage(note: NoteDocument | undefined, notes: readonly NoteDocument[] | undefined, userId: string | null | undefined, openNote: (id: string) => void, toolbar?: HTMLElement | null): PageLink {
  const { tasks } = useUnifiedTasks();
  const noteId = note?.id ?? '';
  const owner = userId ?? null;

  const ticks = JSON.stringify([...ticksFor(noteId, tasks)]);
  const tasksDone = useMemo(() => new Map(JSON.parse(ticks) as [string, boolean][]), [ticks]);

  const onTasks = useCallback<NonNullable<PageLink['onTasks']>>((found) => takePageTasks(noteId, found, owner), [noteId, owner]);

  const otherPages = useCallback(async (): Promise<FindablePage[]> => {
    const others = (notes ?? [])
      .filter((other) => other.id !== noteId && !other.archived)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, FIND_IN);
    const repository = LocalWorkspace.getLocalWorkspace(owner ?? 'local-user').getRepository();
    return Promise.all(others.map(async (other): Promise<FindablePage> => {
      const name = other.title || 'Untitled note';
      if (other.contentType === 'kanban') {
        return {
          id: other.id,
          name,
          text: (other.kanbanCards ?? [])
            .filter((card) => !card.archivedAt)
            .map((card) => [card.label || card.title, card.description].filter(Boolean).join('\n'))
            .join('\n'),
        };
      }
      const record = await repository.getNote(other.id).catch(() => null);
      return record?.contentType === 'canvas' ? { id: other.id, name, scene: { files: {}, ...record.canvasData } as unknown as FindablePage['scene'] } : { id: other.id, name, text: '' };
    }));
  }, [notes, noteId, owner]);

  return useMemo(
    () => ({ name: note?.title, onTasks, tasksDone, otherPages, openPage: openNote, readPicture, toolbar }),
    [note?.title, onTasks, tasksDone, otherPages, openNote, toolbar],
  );
}
