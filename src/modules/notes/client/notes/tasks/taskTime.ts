import { clockLabel, lengthLabel, readLine, readTask, type When } from '@/packages/notes-board/src/NotesTiles/when';
import type { UnifiedTask } from '@/src/client/repositories/tasksStorageAdapter';

export { clockLabel, lengthLabel, readLine, readTask };

const pad = (n: number) => String(n).padStart(2, '0');

/** `15:00` as the task store keeps it: `3:00 PM`. */
export function toStored(time: string): string {
  const [hour, minute] = time.split(':').map(Number);
  return `${hour % 12 || 12}:${pad(minute)} ${hour < 12 ? 'AM' : 'PM'}`;
}

export function fromStored(time?: string): string | null {
  const m = time?.match(/^(\d{1,2}):(\d{2}) (AM|PM)$/);
  return m ? `${pad((Number(m[1]) % 12) + (m[3] === 'PM' ? 12 : 0))}:${m[2]}` : null;
}

const minutesIn = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

export function lengthOf(task: Partial<UnifiedTask>): number | null {
  if (task.minutes) return task.minutes;
  const [from, to] = [fromStored(task.timeStr), fromStored(task.endTimeStr)];
  return from && to ? (minutesIn(to) - minutesIn(from) + 1440) % 1440 || null : null;
}

/** The time fields of a task, all of them, so clearing a time clears it everywhere. */
export function timeFields(time: string | null, minutes: number | null): Pick<UnifiedTask, 'timeStr' | 'endTimeStr' | 'minutes'> {
  const end = time && minutes ? (minutesIn(time) + minutes) % 1440 : null;
  return {
    timeStr: time ? toStored(time) : undefined,
    endTimeStr: end === null ? undefined : toStored(`${pad(Math.floor(end / 60))}:${pad(end % 60)}`),
    minutes: minutes ?? undefined,
  };
}

export const dateOf = (task: Pick<UnifiedTask, 'year' | 'month' | 'day'>) => new Date(task.year, task.month, task.day);
/** `2027-01-04` */
export const dayKey = (task: Pick<UnifiedTask, 'year' | 'month' | 'day'>) => `${task.year}-${pad(task.month + 1)}-${pad(task.day)}`;
export const dayFields = (date: Date) => ({ year: date.getFullYear(), month: date.getMonth(), day: date.getDate() });

/** Earliest first; on one day, those without a time last. */
export const byTime = (a: UnifiedTask, b: UnifiedTask) =>
  dateOf(a).getTime() - dateOf(b).getTime() || (fromStored(a.timeStr) ?? '99').localeCompare(fromStored(b.timeStr) ?? '99') || a.createdAt - b.createdAt;

export function startOf(task: UnifiedTask): Date {
  const start = dateOf(task);
  const time = fromStored(task.timeStr);
  if (time) start.setMinutes(minutesIn(time));
  return start;
}

export function whenLabel(task: UnifiedTask): string {
  const [time, minutes] = [fromStored(task.timeStr), lengthOf(task)];
  return [time && clockLabel(time), minutes && lengthLabel(minutes)].filter(Boolean).join(', ');
}

export function dayLabel(date: Date, now = new Date()): string {
  const days = Math.round((new Date(date).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 864e5);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return date.toLocaleDateString('en-US', days > 1 && days < 7 ? { weekday: 'long' } : { weekday: 'short', month: 'short', day: 'numeric' });
}

export type { When };
