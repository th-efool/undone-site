import type { Grade } from '../grades';

/** What this page brought up by itself, and how that was taken. It lives in the browser; the next look at Today carries it to the server, so that other devices know. */
export const MEMORY_HEADER = 'x-social-memory';
export const FAMILIES = ['friends', 'party', 'study', 'setup'] as const;
export type Family = (typeof FAMILIES)[number];
export interface Said {
  /** When it was last shown, in ms. */
  at: number;
  /** How often in a row it was sent away. */
  no: number;
  /** They took it up the last time. */
  yes?: 1;
  /** Which wording it had. */
  w: number;
}
export interface Memory {
  /** The last large one, and how many there were on `day`. */
  full: number;
  day: string;
  fulls: number;
  /** Large ones sent away one after another. */
  noes: number;
  /** By kind and subject: "missing", "friend-party:maya:2026-05-02". */
  said: Record<string, Said>;
  /** How often each kind of thing was taken up and sent away. */
  taste: Partial<Record<Family, [took: number, closed: number]>>;
  /** The highest grade I was told about. 0: never. */
  grade: Grade | 0;
  /** Asked for fewer of them, and when that was decided. */
  rare: { on: boolean; at: number };
}
export const EMPTY: Memory = { full: 0, day: '', fulls: 0, noes: 0, said: {}, taste: {}, grade: 0, rare: { on: false, at: 0 } };

const KEPT_MS = 90 * 86_400_000;
const MOST = 60;
const KEY = /^[\w:.-]{1,120}$/;
const whole = (value: unknown, most: number) => (typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(most, Math.round(value))) : 0);
const part = (value: unknown) => (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;

/** Whatever was saved or sent, cut to what a memory can be: a browser may send anything, and it only ever changes this person's own popups. Always in the same order. */
export function readMemory(saved: unknown, now = Date.now()): Memory {
  const value = part(saved);
  const taste = part(value.taste);
  const rare = part(value.rare);
  const said = Object.entries(part(value.said)).flatMap(([key, one]): [string, Said][] => {
    const { at, no, yes, w } = part(one);
    const when = whole(at, now);
    return KEY.test(key) && when > now - KEPT_MS ? [[key, { at: when, no: whole(no, 9), ...(yes === 1 && { yes: 1 as const }), w: whole(w, 9) }]] : [];
  });
  const newest = said.sort(([a, one], [b, other]) => other.at - one.at || a.localeCompare(b)).slice(0, MOST).sort(([a], [b]) => a.localeCompare(b));
  return {
    full: whole(value.full, now), day: typeof value.day === 'string' && /^\d{4}-\d\d-\d\d$/.test(value.day) ? value.day : '', fulls: whole(value.fulls, 99), noes: whole(value.noes, 99),
    said: Object.fromEntries(newest),
    taste: Object.fromEntries(FAMILIES.flatMap((family) => { const pair = taste[family]; return Array.isArray(pair) ? [[family, [whole(pair[0], 12), whole(pair[1], 12)]]] : []; })),
    grade: whole(value.grade, 7) as Memory['grade'], rare: { on: rare.on === true, at: whole(rare.at, now) },
  };
}
export function memoryFrom(header: string | null): Memory {
  try { return readMemory(header && header.length < 12_000 ? JSON.parse(header) : null); } catch { return readMemory(null); }
}
export const sameMemory = (a: Memory, b: Memory) => JSON.stringify(readMemory(a)) === JSON.stringify(readMemory(b));

/** Two memories of one person, in whatever order they come and however often: the later word counts. */
export function merge(a: Memory, b: Memory): Memory {
  const said = { ...a.said };
  for (const [key, one] of Object.entries(b.said)) {
    const mine = said[key];
    if (!mine || one.at > mine.at || (one.at === mine.at && (one.no > mine.no || (one.no === mine.no && (one.yes ?? 0) > (mine.yes ?? 0))))) said[key] = one;
  }
  const last = a.full === b.full ? { full: a.full, noes: Math.max(a.noes, b.noes) } : a.full > b.full ? a : b;
  const day = a.day === b.day ? { day: a.day, fulls: Math.max(a.fulls, b.fulls) } : a.day > b.day ? a : b;
  return readMemory({
    full: last.full, noes: last.noes, day: day.day, fulls: day.fulls, said, grade: Math.max(a.grade, b.grade),
    taste: Object.fromEntries(FAMILIES.flatMap((family) => { const [one, other] = [a.taste[family], b.taste[family]]; return one || other ? [[family, [Math.max(one?.[0] ?? 0, other?.[0] ?? 0), Math.max(one?.[1] ?? 0, other?.[1] ?? 0)]]] : []; })),
    rare: a.rare.at > b.rare.at || (a.rare.at === b.rare.at && a.rare.on) ? a.rare : b.rare,
  });
}
