import { tasksStorageAdapter as store, type UnifiedTask } from '@/src/client/repositories/tasksStorageAdapter';
import type { ScheduleTaskRecord } from '@/src/modules/notes/shared/personal-workspace/contracts';
import { LocalWorkspace } from '../../personal-workspace/local/facade';

const KEY = 'undone_tasks_known';

/** A task as another device wrote it, over what this browser knows of it. */
function fromRecord(record: ScheduleTaskRecord, mine?: UnifiedTask): UnifiedTask | null {
  const day = record.date.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!day) return mine ?? null;
  return {
    ...mine,
    id: record.id, title: record.title, status: record.status, noteId: record.noteId, category: record.category, color: record.color,
    year: Number(day[1]), month: Number(day[2]) - 1, day: Number(day[3]),
    timeStr: record.startTime, endTimeStr: record.endTime, minutes: record.minutes, rounds: record.rounds,
    pageDone: record.pageDone, pageDay: record.pageDay, repeat: record.repeat, repeatOf: record.repeatOf, steps: record.steps, remind: record.remind, doneAt: record.doneAt,
    createdAt: Date.parse(record.createdAt) || mine?.createdAt || Date.now(),
  };
}

/**
 * The task list and the synced workspace as one. A task that was in the workspace before and is gone now was deleted
 * elsewhere; one that never was there goes in.
 */
export function together(mine: readonly UnifiedTask[], theirs: readonly ScheduleTaskRecord[], known: ReadonlySet<string>, unsaved: ReadonlySet<string>) {
  const records = new Map(theirs.map((record) => [record.id, record]));
  const tasks: UnifiedTask[] = [];
  const add: UnifiedTask[] = [];
  for (const task of mine) {
    const record = records.get(task.id);
    records.delete(task.id);
    if (record && !unsaved.has(task.id)) tasks.push(fromRecord(record, task)!);
    else if (record || !known.has(task.id) || unsaved.has(task.id)) {
      tasks.push(task);
      add.push(task);
    }
  }
  for (const record of records.values()) {
    const task = unsaved.has(record.id) ? null : fromRecord(record);
    if (task) tasks.push(task);
  }
  return { tasks, add };
}

const readKnown = (userId: string): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(`${KEY}:${userId}`) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
};
/** With its empty fields left out and in one order, so two that say the same are the same. */
const plain = (tasks: readonly UnifiedTask[]) => JSON.stringify(tasks.map((task) => Object.entries(task).filter(([, value]) => value !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))));

let running: Promise<void> | null = null;
let again = false;
/** Takes over what other devices did to the tasks, and backs up what only this browser has. */
export function carryTasks(userId: string): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      const unsaved = await store.settled();
      const mine = store.getTasks(userId);
      const theirs = await LocalWorkspace.getLocalWorkspace(userId).getScheduleTasks();
      // Something was changed meanwhile: what was read may be older than that.
      if (store.getTasks(userId) !== mine) {
        again = true;
        continue;
      }
      const { tasks, add } = together(mine, theirs, readKnown(userId), unsaved);
      if (plain(tasks) !== plain(mine)) store.saveTasks(tasks, userId);
      add.forEach((task) => store.backUp(task, userId));
      const failed = await store.settled();
      localStorage.setItem(`${KEY}:${userId}`, JSON.stringify([...theirs.map(({ id }) => id), ...add.map(({ id }) => id).filter((id) => !failed.has(id))]));
    } while (again);
  })().catch((error) => console.warn('[tasks] Could not take over tasks from the workspace:', error)).finally(() => { running = null; });
  return running;
}

export function carryAlong(userId: string): () => void {
  void carryTasks(userId);
  return LocalWorkspace.getLocalWorkspace(userId).onExternalChange(() => void carryTasks(userId));
}
