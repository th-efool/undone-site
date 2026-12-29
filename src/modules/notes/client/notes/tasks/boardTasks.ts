import { tasksStorageAdapter, type UnifiedTask } from '@/src/client/repositories/tasksStorageAdapter';
import type { BoardColumn, BoardCard } from '../adapters/kanban.adapter';
import { dayFields, timeFields } from './taskTime';

const boardTaskPrefix = (noteId: string) => `page:${noteId}:card:`;
export const boardCardTaskId = (noteId: string, cardId: string | number) =>
  `${boardTaskPrefix(noteId)}${String(cardId)}`;

function parseCardSchedule(card: BoardCard): { date: Date; time: string | null; minutes: number | null } | null {
  const planned = typeof card.plannedAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(card.plannedAt) ? card.plannedAt : '';
  const due = typeof (card.dueDate || card.deadline) === 'string' && /^\d{4}-\d{2}-\d{2}/.test(String(card.dueDate || card.deadline))
    ? String(card.dueDate || card.deadline)
    : '';
  const dayStr = (planned || due).slice(0, 10);
  if (!dayStr) return null;
  const [y, m, d] = dayStr.split('-').map(Number);
  if (!y || !m || !d) return null;
  const time = planned.includes('T') && /^\d{2}:\d{2}/.test(planned.slice(11, 16)) ? planned.slice(11, 16) : null;
  const minutes = typeof card.minutes === 'number' && card.minutes > 0 ? card.minutes : null;
  return { date: new Date(y, m - 1, d), time, minutes };
}

/** Builds a transient or stored `UnifiedTask` for calendar links (`.ics`, Google, Outlook) or focus timer. */
export function cardToUnifiedTask(
  noteId: string,
  card: { id: string | number; label?: string; dueDate?: string; deadline?: string; plannedAt?: string; minutes?: number },
  done = false,
): UnifiedTask {
  const sched = parseCardSchedule(card as BoardCard);
  const now = new Date();
  const date = sched?.date ?? new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return {
    id: boardCardTaskId(noteId, card.id),
    title: card.label?.trim() || 'Untitled card',
    ...dayFields(date),
    ...timeFields(sched?.time ?? null, sched?.minutes ?? (card.minutes || null)),
    noteId,
    category: 'Notes',
    tone: 'blue',
    status: done ? 'completed' : 'pending',
    pageDone: done,
    createdAt: Date.now(),
  };
}

/**
 * Syncs dated or planned cards on a Kanban board into the app's unified Tasks list (`TasksPanel`),
 * with bidirectional completion ticking just like tile pages (`pageTasks.ts`).
 */
export function syncBoardTasks(
  noteId: string,
  columns: readonly BoardColumn[],
  cards: readonly BoardCard[],
  userId: string | null,
): void {
  if (!noteId) return;
  const start = boardTaskPrefix(noteId);
  const existing = new Map(
    tasksStorageAdapter
      .getTasks(userId)
      .filter(({ id }) => id.startsWith(start))
      .map((t) => [t.id, t]),
  );

  const doneColumns = new Set(
    columns
      .filter((col) => col.finishes ?? /^done$/i.test(col.label.trim()))
      .map((col) => col.id),
  );

  for (const card of cards) {
    if (card.archivedAt) continue;
    const sched = parseCardSchedule(card);
    if (!sched) continue;
    const id = boardCardTaskId(noteId, card.id);
    const old = existing.get(id);
    existing.delete(id);
    const cardDone = doneColumns.has(card.column);
    const fields = {
      title: card.label?.trim() || 'Untitled card',
      ...dayFields(sched.date),
      ...timeFields(sched.time, sched.minutes),
    };

    if (!old) {
      tasksStorageAdapter.addTask(
        {
          ...fields,
          id,
          noteId,
          category: 'Notes',
          tone: 'blue',
          status: cardDone ? 'completed' : 'pending',
          pageDone: cardDone,
        },
        userId,
      );
      continue;
    }

    const tickedInPanel =
      old.pageDone !== undefined &&
      (old.status === 'completed') !== old.pageDone &&
      cardDone === old.pageDone;
    const next: Partial<UnifiedTask> = {
      ...fields,
      pageDone: cardDone,
      status: tickedInPanel ? old.status : cardDone ? 'completed' : 'pending',
    };
    if (Object.entries(next).some(([key, val]) => old[key as keyof UnifiedTask] !== val)) {
      tasksStorageAdapter.updateTask(id, next, userId);
    }
  }

  existing.forEach((stale) => tasksStorageAdapter.removeTask(stale.id, userId));
}

/** Returns card IDs whose task was ticked/unticked inside `TasksPanel` and needs updating on the board. */
export function boardTaskTicks(
  noteId: string,
  tasks: readonly UnifiedTask[],
): Map<string, boolean> {
  const start = boardTaskPrefix(noteId);
  return new Map(
    tasks
      .filter(
        (task) =>
          task.id.startsWith(start) &&
          task.pageDone !== undefined &&
          (task.status === 'completed') !== task.pageDone,
      )
      .map((task) => [task.id.slice(start.length), task.status === 'completed']),
  );
}
