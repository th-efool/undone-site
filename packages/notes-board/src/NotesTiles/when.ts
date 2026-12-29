/** Reads days, times and lengths out of ordinary typing: "Read ch 7 fri 3pm 45m". Pure, no DOM. */

export interface When {
  /** Midnight, local time, of the day it is for. */
  date: Date | null;
  /** 24 hour `HH:MM`. */
  time: string | null;
  minutes: number | null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
const DAY =
  `today|tonight|tomorrow|tmrw?|(?:next )?(?:sun|mon|tue|wed|thu|fri|sat)(?:day|s|sday|nesday|r|rs|rsday|urday)?` +
  `|\\d{1,2}(?:st|nd|rd|th)? ${MONTH}|${MONTH} \\d{1,2}(?:st|nd|rd|th)?|in \\d{1,2} (?:days?|weeks?)`;
const CLOCK = '(?:at )?(\\d{1,2})(?::(\\d{2}))? ?(am|pm)\\b|(?:at )?([01]?\\d|2[0-3]):([0-5]\\d)\\b|noon\\b|midnight\\b';
const LENGTH = '(?:for )?(\\d+(?:\\.\\d+)?) ?(?:h|hrs?|hours?)(?: ?(\\d{1,2}) ?(?:m|mins?|minutes?)?)?\\b|(?:for )?(\\d{1,3}) ?(?:m|mins?|minutes?)\\b';

const midnight = (now: Date, days = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
const pad = (n: number) => String(n).padStart(2, '0');

function readDay(word: string, now: Date): Date | null {
  const w = word.toLowerCase();
  if (w === 'today' || w === 'tonight') return midnight(now);
  if (/^(tomorrow|tmrw?)$/.test(w)) return midnight(now, 1);
  const ahead = w.match(/^in (\d+) (day|week)/);
  if (ahead) return midnight(now, Number(ahead[1]) * (ahead[2] === 'week' ? 7 : 1));
  const number = w.match(/\d{1,2}/);
  if (number) {
    const month = MONTHS.findIndex((name) => w.includes(name));
    const day = Number(number[0]);
    if (month < 0 || day < 1 || day > 31) return null;
    const date = new Date(now.getFullYear(), month, day);
    if (date.getMonth() !== month) return null;
    // The year is left out, so take the nearest one: "4 Jan" typed in December is next month.
    const gap = (date.getTime() - midnight(now).getTime()) / 864e5;
    if (gap < -183) date.setFullYear(date.getFullYear() + 1);
    if (gap > 183) date.setFullYear(date.getFullYear() - 1);
    return date;
  }
  const next = w.startsWith('next ');
  const weekday = DAYS.indexOf(w.replace('next ', '').slice(0, 3));
  return midnight(now, ((weekday - now.getDay() + 7) % 7 || 7) + (next && weekday > now.getDay() ? 7 : 0));
}

function readClock(m: RegExpMatchArray): string | null {
  const text = m[0].toLowerCase();
  if (text.includes('noon')) return '12:00';
  if (text.includes('midnight')) return '00:00';
  if (m[3]) {
    const hour = Number(m[1]);
    if (hour < 1 || hour > 12) return null;
    return `${pad((hour % 12) + (m[3].toLowerCase() === 'pm' ? 12 : 0))}:${m[2] ?? '00'}`;
  }
  return `${pad(Number(m[4]))}:${m[5]}`;
}

/** Takes the first day, time and length out of a line and gives back the rest. */
export function readTask(line: string, now = new Date()): When & { title: string } {
  let rest = ` ${line} `;
  const take = (pattern: string): RegExpMatchArray | null => {
    const found = rest.match(new RegExp(`(?<=\\s)@?(?:on |by )?(?:${pattern})(?=[\\s,.!?])`, 'i'));
    return found;
  };
  const cut = (m: RegExpMatchArray) => {
    rest = `${rest.slice(0, m.index)} ${rest.slice(m.index! + m[0].length)}`;
  };
  let date: Date | null = null;
  let time: string | null = null;
  let minutes: number | null = null;

  const day = take(DAY);
  if (day) {
    date = readDay(day[0].trim().replace(/^@/, '').replace(/^(on|by) /i, ''), now);
    if (date) cut(day);
  }
  const clock = take(CLOCK);
  if (clock) {
    time = readClock(clock);
    if (time) cut(clock);
  }
  const length = take(LENGTH);
  if (length) {
    minutes = length[3] ? Number(length[3]) : Math.round(Number(length[1]) * 60) + Number(length[2] ?? 0);
    if (minutes > 0 && minutes <= 720) cut(length);
    else minutes = null;
  }
  if (time && !date) date = midnight(now);
  return { title: rest.replace(/\s+/g, ' ').trim(), date, time, minutes };
}

export function clockLabel(time: string): string {
  const [hour, minute] = time.split(':').map(Number);
  return `${hour % 12 || 12}${minute ? `:${pad(minute)}` : ''}${hour < 12 ? 'am' : 'pm'}`;
}

export const lengthLabel = (minutes: number) =>
  minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ''}`;

/** What a note keeps: `@2 Jan 3pm 45m`. A day that is typed as "fri" must not move every week. */
export const stamp = ({ date, time, minutes }: When): string =>
  date
    ? `@${[`${date.getDate()} ${MONTH_NAMES[date.getMonth()]}`, time && clockLabel(time), minutes && lengthLabel(minutes).replace(' ', '')].filter(Boolean).join(' ')}`
    : '';

/** `@` then a day, with an optional time and length after it. */
const MARK = new RegExp(`(?<=^|[\\s>])@(?:${DAY})(?: (?:${CLOCK}))?(?: (?:${LENGTH}))?(?![\\w])`, 'gi');

export const stampAll = (text: string, now = new Date()): string =>
  text.replace(MARK, (raw) => stamp(readTask(raw, now)) || raw);

export interface Due extends When {
  date: Date;
  raw: string;
  label: string;
  late: boolean;
}

export function dueIn(text: string, now = new Date()): Due | null {
  const raw = text.match(new RegExp(MARK.source, 'i'))?.[0];
  if (!raw) return null;
  const { date, time, minutes } = readTask(raw, now);
  if (!date) return null;
  const end = new Date(date);
  if (time) end.setHours(Number(time.slice(0, 2)), Number(time.slice(3)) + (minutes ?? 0));
  else end.setHours(23, 59);
  return { date, time, minutes, raw, label: stamp({ date, time, minutes }).slice(1), late: end < now };
}
