import type { PageTask } from '@undone/notes-board/canvas';
import { tasksStorageAdapter, type UnifiedTask } from '@/src/client/repositories/tasksStorageAdapter';
import { timeFields } from './taskTime';

const prefix = (noteId: string) => `page:${noteId}:`;
export const isPageTask = (task: UnifiedTask) => task.id.startsWith('page:');

/**
 * Tasks with a day on a page, in the app's task list. The page owns their words and their day; ticking works from both
 * ends. `pageDone` is what the page said last: when the list says something else, somebody ticked it there.
 */
export function takePageTasks(noteId: string, tasks: readonly PageTask[], userId: string | null): void {
  const start = prefix(noteId);
  const mine = new Map(tasksStorageAdapter.getTasks(userId).filter(({ id }) => id.startsWith(start)).map((task) => [task.id, task]));
  for (const task of tasks) {
    const id = start + task.title.toLowerCase();
    const old = mine.get(id);
    mine.delete(id);
    const fields = { title: task.title, year: task.year, month: task.month, day: task.day, ...timeFields(task.time, task.minutes) };
    if (!old) {
      tasksStorageAdapter.addTask({ ...fields, id, noteId, category: 'Notes', tone: 'blue', status: task.done ? 'completed' : 'pending', pageDone: task.done }, userId);
      continue;
    }
    const tickedHere = old.pageDone !== undefined && (old.status === 'completed') !== old.pageDone && task.done === old.pageDone;
    const next: Partial<UnifiedTask> = { ...fields, pageDone: task.done, status: tickedHere ? old.status : task.done ? 'completed' : 'pending' };
    if (Object.entries(next).some(([key, value]) => old[key as keyof UnifiedTask] !== value)) tasksStorageAdapter.updateTask(id, next, userId);
  }
  mine.forEach((task) => tasksStorageAdapter.removeTask(task.id, userId));
}

/** What was ticked in the list and the page does not know yet, by title. */
export const ticksFor = (noteId: string, tasks: readonly UnifiedTask[]): Map<string, boolean> =>
  new Map(
    tasks
      .filter((task) => task.id.startsWith(prefix(noteId)) && task.pageDone !== undefined && (task.status === 'completed') !== task.pageDone)
      .map((task) => [task.title, task.status === 'completed']),
  );
