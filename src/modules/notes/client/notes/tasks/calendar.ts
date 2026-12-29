import type { UnifiedTask } from '@/src/client/repositories/tasksStorageAdapter';
import { readRepeat } from '@/packages/notes-board/src/NotesTiles/when';
import { dateOf, fromStored, lengthOf, startOf } from './taskTime';

const pad = (n: number) => String(n).padStart(2, '0');
const day = (date: Date) => `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
const local = (date: Date) => `${day(date)}T${pad(date.getHours())}${pad(date.getMinutes())}00`;
const nextDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);

/** A task with a time takes its length, or half an hour. One without takes the day. */
function span(task: UnifiedTask) {
  const start = startOf(task);
  const timed = Boolean(fromStored(task.timeStr));
  return { start, timed, end: timed ? new Date(start.getTime() + (lengthOf(task) ?? 30) * 60_000) : nextDay(dateOf(task)) };
}

export function googleLink(task: UnifiedTask): string {
  const { start, end, timed } = span(task);
  const query = new URLSearchParams({ action: 'TEMPLATE', text: task.title, dates: timed ? `${local(start)}/${local(end)}` : `${day(start)}/${day(end)}` });
  return `https://calendar.google.com/calendar/render?${query}`;
}

export function outlookLink(task: UnifiedTask): string {
  const { start, end, timed } = span(task);
  const at = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}${timed ? `T${pad(date.getHours())}:${pad(date.getMinutes())}:00` : ''}`;
  const query = new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: task.title, startdt: at(start), enddt: at(end), ...(!timed && { allday: 'true' }) });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${query}`;
}

const escape = (text: string) => text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** Lines are at most 75 bytes; longer ones go on after a space. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let row = '';
  for (const letter of line) {
    if (encoder.encode(row + letter).length > (out.length ? 74 : 75)) {
      out.push(row);
      row = '';
    }
    row += letter;
  }
  return [...out, row].join('\r\n ');
}

/** Only what comes back on set days: a calendar cannot know when something was finished. */
function rule(task: UnifiedTask): string[] {
  const repeat = task.repeat ? readRepeat(task.repeat) : null;
  if (!repeat || repeat.after) return [];
  const days = repeat.days.map((n) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][n]).join(',');
  return [`RRULE:FREQ=${{ day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY' }[repeat.unit]}${repeat.n > 1 ? `;INTERVAL=${repeat.n}` : ''}${days ? `;BYDAY=${days}` : ''}`];
}

/** A file every calendar opens. The same task always has the same id, so opening it twice does not double it. */
export function toIcs(tasks: readonly UnifiedTask[], now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const events = tasks.flatMap((task) => {
    const { start, end, timed } = span(task);
    const at = (name: string, date: Date) => (timed ? `${name}:${local(date)}` : `${name};VALUE=DATE:${day(date)}`);
    return [
      'BEGIN:VEVENT', `UID:${task.id.replace(/[^\w-]/g, '-')}@undone`, `DTSTAMP:${stamp}`, at('DTSTART', start), at('DTEND', end), `SUMMARY:${escape(task.title)}`, ...rule(task),
      ...(timed ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escape(task.title)}`, 'TRIGGER:-PT10M', 'END:VALARM'] : []),
      'END:VEVENT',
    ];
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Undone//Tasks//EN', ...events, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}

export function downloadIcs(tasks: readonly UnifiedTask[], name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([toIcs(tasks)], { type: 'text/calendar' }));
  link.download = `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'Tasks'}.ics`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 20_000);
}
