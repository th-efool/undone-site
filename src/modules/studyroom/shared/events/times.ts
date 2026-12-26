import { EVENT, type CohortEvent } from './contracts';

/** All of it in the zone and the language of whoever looks. */
const MINUTE = 60_000;
const dayOf = (at: number | string, plus = 0) => { const day = new Date(at); return new Date(day.getFullYear(), day.getMonth(), day.getDate() + plus); };

export function dayText(at: string, now: number): string {
  const day = dayOf(at).getTime();
  if (day === dayOf(now).getTime()) return 'Today';
  if (day === dayOf(now, 1).getTime()) return 'Tomorrow';
  return new Date(at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}
const twelve = () => new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12;
/** "7:30 AM", or "07:30" where the clock has 24 hours. */
export const timeText = (at: string | Date) => new Date(at).toLocaleTimeString(undefined, { hour: twelve() ? 'numeric' : '2-digit', minute: '2-digit' });
/** "9 PM", or "21:00" where the clock has 24 hours. */
export const hourText = (at: Date) => (twelve() ? at.toLocaleTimeString(undefined, { hour: 'numeric' }) : timeText(at));
export const minutesLeft = (endsAt: string, now: number) => Math.max(1, Math.ceil((Date.parse(endsAt) - now) / MINUTE));

const pad = (value: number) => String(value).padStart(2, '0');
/** What `<input type="date">` wants. */
export const dateValue = (now: number, plus = 0) => { const day = dayOf(now, plus); return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`; };
/** A day and a time from the two inputs; null while one of them is empty. */
export function atTime(date: string, time: string): Date | null {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const at = new Date(year, month - 1, day, hour, minute);
  return Number.isNaN(at.getTime()) ? null : at;
}

const FIRST = 7;
const LAST = 22;
export const EVENING = 19;
/** Three full hours to offer for a day: the next ones today, the evening on any other day. None that has passed or when something else is on. */
export function hoursFor(date: string, now: number, events: Pick<CohortEvent, 'startsAt' | 'endsAt'>[]): Date[] {
  const free = (at: number) => at >= now + 10 * MINUTE && !events.some((event) => at >= Date.parse(event.startsAt) - EVENT.apartMs && at < Date.parse(event.endsAt));
  const from = date === dateValue(now) ? FIRST : EVENING;
  return Array.from({ length: LAST - from + 1 }, (_, index) => atTime(date, `${from + index}:00`)!).filter((at) => free(at.getTime())).slice(0, 3);
}
