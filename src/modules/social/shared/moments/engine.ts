import type { FeedItem, Today } from '../cards';
import type { SocialAction } from '../contracts';
import type { Mood } from '../creature/Creature';
import type { Grade } from '../grades';
import type { Look } from '../look';
import type { Chip } from '../today/Chips';
import type { Family, Memory } from './memory';
import { KINDS } from './registry';

/**
 * What the page brings up by itself. Everything that could be said lies in `registry.ts`; this decides, in the browser and out of what is loaded anyway,
 * whether to say one of them now, which one, how loudly, and in which words. Nothing here asks a server.
 */
export type Deed =
  | { do: 'act'; actions: SocialAction[]; say?: string }
  | { do: 'go'; href: string }
  | { do: 'open'; sheet: 'partner' | 'creature' | 'streak' | 'grades' } | { do: 'open'; sheet: 'hello'; ids: string[] } | { do: 'open'; sheet: 'bracelet'; id: string }
  | { do: 'chat'; userId: string }
  | { do: 'share' | 'invite' | 'push' };
/** `full`: a paper over the page. `banner`: a line at the foot of it. */
export type Slot = 'full' | 'banner';
/** One thing a kind could say now. */
export interface Found {
  /** Whom or what it is about, so that it is said once for each. */
  key?: string;
  /** 0 to 15: how much today makes it matter. */
  rush?: number;
  /** The same in several ways, so that it does not wear out. A second line only for what a friend said, or a figure: nobody reads an explanation. */
  say: readonly (readonly [title: string, body?: string])[];
  main: { label: string; deed: Deed };
  other?: { label: string; deed?: Deed };
  who: { id: string; look: Look; mood: Mood }[];
  /** What comes with it, instead of a sentence. */
  chips?: readonly Chip[];
  /** Several people, each with what they did. */
  list?: { id: string; name: string; look: Look; words: string; what: { kind: string; n?: number } }[];
  prop?: { bracelet: string } | { grade: Grade };
  confetti?: true;
  /** Whom else it covers, by `key`: they count as said too. */
  covers?: string[];
  /** Seeing it means having been told about this grade. */
  grade?: Grade;
}
export interface Kind {
  id: string;
  family: Family;
  slot: Slot;
  /** May be said as a line when a paper would be too much now. */
  small?: true;
  /** Which matters more, 0 to 100. */
  base: number;
  /** Once for each subject, or so many days after it was taken up. */
  again: 'once' | number;
  /** It asks for something, so it waits until they have looked around. */
  asks?: true;
  find: (scene: Scene) => Found[];
}
export interface Scene {
  data: Today;
  feed: FeedItem[];
  memory: Memory;
  now: number;
  /** On my own clock. */
  today: string;
  hour: number;
  monday: boolean;
  /** This browser could deliver nudges and nobody decided yet. */
  canPush: boolean;
  /** Shown since they came. */
  visit: { full: boolean; banner: boolean; /** For how long they have been here, in ms. */ for: number };
}
export interface Moment extends Omit<Found, 'say' | 'key' | 'rush'> { id: string; key: string; family: Family; slot: Slot; title: string; body?: string; w: number }

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Between two papers, and after two in a row were sent away. */
export const GAP = 4 * HOUR;
export const LONG_GAP = 20 * HOUR;
export const MOST_A_DAY = 3;
/** When they asked for fewer: only what comes from a person or is an achievement. */
const RARE_BASE = 80;
/** Days of quiet after it was sent away once, twice, … */
const WAITS = [2, 5, 12, 30];
/** First the page, then what it wants to say. */
export const SOON = 1400;
export const LATER = 6000;

const hash = (text: string) => [...text].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7);
const waits = (kind: Kind, key: string, { memory, now }: Scene) => {
  const last = memory.said[key];
  if (!last) return false;
  if (kind.again === 'once') return true;
  const days = last.yes ? kind.again : last.no ? Math.max(WAITS[Math.min(last.no, WAITS.length) - 1], Math.min(kind.again, 1)) : 1;
  return now - last.at < days * DAY - HOUR;
};
/** What they usually take up moves a little ahead of its neighbours, never far. */
const tasteOf = ({ taste }: Memory, family: Family) => { const [took, closed] = taste[family] ?? [0, 0]; return Math.max(-12, Math.min(12, 24 * ((took + 1) / (took + closed + 2) - 0.5))); };

function mayBeFull({ memory, now, today, visit }: Scene) {
  const gap = memory.rare.on ? DAY : memory.noes >= 2 ? LONG_GAP : GAP;
  return !visit.full && now - memory.full >= gap && (memory.day !== today || memory.fulls < MOST_A_DAY);
}

/** The one thing to say now, or nothing. */
export function pick(scene: Scene, kinds: readonly Kind[] = KINDS): Moment | null {
  const { data: { me }, memory, today, visit } = scene;
  if (visit.for < SOON) return null;
  const full = mayBeFull(scene);
  const found = kinds
    .filter((kind) => (me.guest ? kind.id === 'guest-sign-up' : kind.id !== 'guest-sign-up') && (!kind.asks || visit.for >= LATER) && (!memory.rare.on || kind.base >= RARE_BASE))
    .flatMap((kind) => kind.find(scene).map((one) => ({ kind, one, key: one.key ? `${kind.id}:${one.key}` : kind.id })))
    .filter(({ kind, key }) => !waits(kind, key, scene))
    .map((each) => ({ ...each, score: each.kind.base + (each.one.rush ?? 0) + tasteOf(memory, each.kind.family) + (hash(me.id + today + each.key) % 5) }))
    .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  for (const { kind, one: { say, key: _key, rush: _rush, ...rest }, key } of found) {
    const slot = kind.slot === 'full' && full ? 'full' : kind.slot === 'banner' || kind.small ? 'banner' : null;
    if (!slot || (slot === 'banner' && visit.banner)) continue;
    const before = Object.entries(memory.said).filter(([one]) => one === kind.id || one.startsWith(`${kind.id}:`)).sort(([, a], [, b]) => b.at - a.at)[0]?.[1];
    let w = hash(me.id + key + today) % say.length;
    if (before?.w === w) w = (w + 1) % say.length;
    const [title, body] = say[w];
    return { ...rest, id: kind.id, family: kind.family, key, slot, title, body, w };
  }
  return null;
}

/** What to remember after it was shown, taken up or sent away. */
export function after(memory: Memory, { id, key, slot, family, w, grade, covers = [] }: Moment, how: 'shown' | 'took' | 'closed', now: number, today: string): Memory {
  const last = memory.said[key];
  if (how === 'shown') {
    return {
      ...memory, said: { ...memory.said, ...Object.fromEntries(covers.map((one) => [`${id}:${one}`, { at: now, no: 0, w }])), [key]: { at: now, no: last?.no ?? 0, w } }, grade: grade ? Math.max(memory.grade, grade) as Memory['grade'] : memory.grade,
      ...(slot === 'full' && { full: now, day: today, fulls: memory.day === today ? memory.fulls + 1 : 1 }),
    };
  }
  const took = how === 'took';
  const [yes, no] = memory.taste[family] ?? [0, 0];
  const next: [number, number] = [yes + Number(took), no + Number(!took)];
  return {
    ...memory, said: { ...memory.said, [key]: { at: now, no: took ? 0 : (last?.no ?? 0) + 1, w, ...(took && { yes: 1 as const }) } },
    // Halved now and then, so that taste can change.
    taste: { ...memory.taste, [family]: next[0] + next[1] > 12 ? next.map((count) => Math.floor(count / 2)) as [number, number] : next },
    ...(slot === 'full' && { noes: took ? 0 : memory.noes + 1 }),
  };
}
