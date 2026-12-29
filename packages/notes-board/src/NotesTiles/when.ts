/** Reads days, times and lengths out of ordinary typing: "Read ch 7 fri 3pm 45m". Pure, no DOM. */

export interface When {
  /** Midnight, local time, of the day it is for. */
  date: Date | null;
  /** 24 hour `HH:MM`. */
  time: string | null;
  minutes: number | null;
  /** How it comes back, in the words of `repeatLabel`. */
  repeat?: string;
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

const WEEKDAY = '(?:sun|mon|tue|wed|thu|fri|sat)(?:day|s|sday|nesday|r|rs|rsday|urday)?';
const REPEAT = `(?:every (?:weekday|(?:other |\\d{1,2} )?(?:day|week|month)s?|${WEEKDAY}(?:(?:, ?| and |, and )${WEEKDAY})*)|daily|weekly|monthly)(?: after (?:done|finishing|i finish))?`;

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

export interface Rule { n: number; unit: 'day' | 'week' | 'month'; days: number[]; after: boolean }
export function readRepeat(words: string): Rule | null {
  const w = words.toLowerCase().replace(/^@/, '');
  const after = / after /.test(w);
  const bare = w.replace(/ after .*/, '');
  if (!new RegExp(`^${REPEAT}$`, 'i').test(w)) return null;
  if (bare === 'every weekday') return { n: 1, unit: 'week', days: [1, 2, 3, 4, 5], after };
  const step = bare.match(/^every (other |\d+ )?(day|week|month)s?$/);
  if (step) return { n: step[1] === 'other ' ? 2 : Math.max(1, Number(step[1] ?? 1)), unit: step[2] as Rule['unit'], days: [], after };
  if (!bare.startsWith('every ')) return { n: 1, unit: bare === 'daily' ? 'day' : bare === 'weekly' ? 'week' : 'month', days: [], after };
  const days = [...new Set([...bare.slice(6).matchAll(new RegExp(`(?<![a-z])${WEEKDAY}`, 'g'))].map(([day]) => DAYS.indexOf(day.slice(0, 3))))];
  return { n: 1, unit: 'week', days: days.sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)), after };
}
const capital = (word: string) => word[0].toUpperCase() + word.slice(1);
/** One way to write each repeat: `every Mon, Thu`, `every 2 weeks`, `every 3 days after done`. */
export function repeatLabel(words: string): string | null {
  const rule = readRepeat(words);
  if (!rule) return null;
  const days = rule.days.join() === '1,2,3,4,5' ? 'weekday' : rule.days.map((day) => capital(DAYS[day])).join(', ');
  return `every ${days || (rule.n > 1 ? `${rule.n} ${rule.unit}s` : rule.unit)}${rule.after ? ' after done' : ''}`;
}
/** The day it comes back. Counted on from its last day, or from today when it is counted from finishing it. Missed ones are skipped. */
export function nextDay(repeat: string, last: Date, now = new Date()): Date | null {
  const rule = readRepeat(repeat);
  if (!rule) return null;
  const today = midnight(now);
  const from = rule.after ? today : midnight(last);
  const step = (count: number) => {
    if (rule.days.length || rule.unit === 'day') return midnight(from, count * (rule.days.length ? 1 : rule.n));
    if (rule.unit === 'week') return midnight(from, count * rule.n * 7);
    const month = new Date(from.getFullYear(), from.getMonth() + count * rule.n, 1);
    return new Date(month.getFullYear(), month.getMonth(), Math.min(from.getDate(), new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()));
  };
  for (let count = 1; count < 5000; count++) {
    const day = step(count);
    if (day >= today && (!rule.days.length || rule.days.includes(day.getDay()))) return day;
  }
  return null;
}

/** Takes the first day, time and length out of a line and gives back the rest. */
export function readTask(line: string, now = new Date()): When & { title: string } {
  const { title, date, time, minutes, repeat } = readLine(line, now);
  return { title, date, time, minutes, ...(repeat && { repeat }) };
}

/** The same, with where in the line the words stood. Those in `leave` stay words. */
export function readLine(line: string, now = new Date(), leave: readonly string[] = []): When & { title: string; marks: [number, number][] } {
  const marks: [number, number][] = [];
  let rest = ` ${line} `;
  const take = (pattern: string): RegExpMatchArray | null => {
    const found = rest.match(new RegExp(`(?<=\\s)@?(?:on |by )?(?:${pattern})(?=[\\s,.!?])`, 'i'));
    return found && leave.includes(found[0].trim().toLowerCase()) ? null : found;
  };
  const cut = (m: RegExpMatchArray) => {
    // The same length, so what is found next still says where it was.
    rest = rest.slice(0, m.index) + ' '.repeat(m[0].length) + rest.slice(m.index! + m[0].length);
    marks.push([m.index! - 1, m.index! - 1 + m[0].length]);
  };
  let date: Date | null = null;
  let time: string | null = null;
  let minutes: number | null = null;

  const again = take(REPEAT);
  const repeat = again ? repeatLabel(again[0].trim()) : null;
  if (again && repeat) cut(again);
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
  if (repeat && !date) {
    const rule = readRepeat(repeat)!;
    date = rule.days.length ? nextDay(repeat, midnight(now, -1), now) : midnight(now);
  }
  if (time && !date) date = midnight(now);
  return { title: rest.replace(/\s+/g, ' ').trim(), date, time, minutes, ...(repeat && { repeat }), marks: marks.sort((a, b) => a[0] - b[0]) };
}

export function clockLabel(time: string): string {
  const [hour, minute] = time.split(':').map(Number);
  return `${hour % 12 || 12}${minute ? `:${pad(minute)}` : ''}${hour < 12 ? 'am' : 'pm'}`;
}

export const lengthLabel = (minutes: number) =>
  minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ''}`;

/** What a note keeps: `@2 Jan 3pm 45m`. A day that is typed as "fri" must not move every week. */
export const stamp = ({ date, time, minutes, repeat }: When): string =>
  date
    ? `@${[`${date.getDate()} ${MONTH_NAMES[date.getMonth()]}`, time && clockLabel(time), minutes && lengthLabel(minutes).replace(' ', ''), repeat].filter(Boolean).join(' ')}`
    : '';

/** `@` then a day, with an optional time and length after it. */
const MARK = new RegExp(`(?<=^|[\\s>])@(?:${REPEAT}|${DAY})(?: (?:${CLOCK}))?(?: (?:${LENGTH}))?(?: (?:${REPEAT}))?(?![\\w])`, 'gi');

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
  const { date, time, minutes, repeat } = readTask(raw, now);
  if (!date) return null;
  const end = new Date(date);
  if (time) end.setHours(Number(time.slice(0, 2)), Number(time.slice(3)) + (minutes ?? 0));
  else end.setHours(23, 59);
  return { date, time, minutes, ...(repeat && { repeat }), raw, label: stamp({ date, time, minutes, repeat }).slice(1), late: end < now };
}
