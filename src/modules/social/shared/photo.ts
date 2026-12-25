import { addDays, daysBetween } from './rules';

/** After this many quiet days a friend steps out of the frame, so that one person who stopped does not spoil every photo. */
export const QUIET_DAYS = 5;
/** More people than this do not fit. */
export const CROWD = 10;

/** Whether somebody belongs in the photo of a day: they did something lately, or have only just become a friend. */
export function belongs(day: string, doneDays: readonly string[], friendsSince: string): boolean {
  if (friendsSince > day) return false;
  if (daysBetween(friendsSince, day) < QUIET_DAYS) return true;
  const from = addDays(day, -QUIET_DAYS);
  return doneDays.some((done) => done >= from && done <= day);
}

export interface Pose {
  /** Percent of the picture: the middle of the feet from the left, the feet from the bottom, and the height. */
  x: number;
  y: number;
  h: number;
  back: boolean;
}
export interface Frame {
  poses: Pose[];
  /** How wide one place in the only row is; null when they stand in two rows. */
  step: number | null;
}

/** Where everybody stands. `me` is always in front, with whoever is next in line at my side. */
export function arrange(count: number, me: number, { perRow, widest }: { perRow: number; widest: number }): Frame {
  const row = (size: number, place: number) => 50 + (place - (size - 1) / 2) * Math.min(100 / size, widest);
  const alone = perRow > 4 ? 85 : 79;
  if (count <= perRow) {
    return { step: Math.min(100 / count, widest), poses: Array.from({ length: count }, (_, index) => ({ x: row(count, index), y: 5, h: alone, back: false })) };
  }
  // An even number splits in half and stands in the gaps between each other; otherwise somebody would vanish behind the middle.
  const even = count % 2 === 0;
  const front = even ? count / 2 : Math.min(perRow, Math.floor(count / 2));
  const first = Math.min(Math.max(0, me - Math.floor((front - 1) / 2)), count - front);
  const step = Math.min(100 / (front + 0.5), widest);
  const at = (place: number, back: boolean) => (even ? 50 + (place - (front - 1) / 2) * step + (back ? step : -step) / 4 : row(back ? count - front : front, place));
  let behind = 0;
  const poses = Array.from({ length: count }, (_, index): Pose => {
    const place = index - first;
    if (place >= 0 && place < front) return { x: at(place, false), y: 4, h: perRow > 4 ? 78 : 69, back: false };
    return { x: at(behind++, true), y: 19, h: perRow > 4 ? 68 : 59, back: true };
  });
  return { step: null, poses };
}

interface Standing {
  id: string;
  done: boolean;
  streak: number;
  /** Anything, when they are here at this moment. */
  now: unknown;
}
/** Everybody in the photo from left to right: me in the middle, whoever shares a promise with me next to me. */
export function lineUp<M extends Standing, F extends Standing & { inFrame: boolean }>(me: M, friends: readonly F[], partner: string | null): (M | F)[] {
  const inside = friends.filter((friend) => friend.inFrame);
  const crowded = inside.length >= CROWD ? new Set([...inside]
    .sort((a, b) => Number(b.id === partner) - Number(a.id === partner) || Number(!!b.now) - Number(!!a.now) || Number(b.done) - Number(a.done) || b.streak - a.streak)
    .slice(0, CROWD - 1).map(({ id }) => id)) : null;
  // Always the same places, so that a photo does not reshuffle while the day goes on.
  const rest = inside.filter(({ id }) => id !== partner && (!crowded || crowded.has(id)));
  const beside = inside.find(({ id }) => id === partner);
  const middle = Math.ceil((rest.length - (beside ? 1 : 0)) / 2);
  return [...rest.slice(0, middle), me, ...(beside ? [beside] : []), ...rest.slice(middle)];
}

const WORDS = ['none', 'one', 'both', 'all three', 'all four', 'all five', 'all six', 'all seven', 'all eight', 'all nine', 'all ten'];
/** "all seven", "both". */
export const allOf = (count: number) => WORDS[count] ?? `all ${count}`;
export const listOf = (names: readonly string[]) => (names.length < 3 ? names.join(' and ') : names.length === 3 ? `${names[0]}, ${names[1]} and ${names[2]}` : `${names[0]}, ${names[1]} and ${names.length - 2} more`);

/** What the photo says about itself; the second half is the one that matters. */
export function headline(crowd: readonly { id: string; name: string; done: boolean }[], me: { id: string; done: boolean }): [plain: string, loud: string] {
  const missing = crowd.filter((one) => !one.done);
  const others = missing.filter((one) => one.id !== me.id).map(({ name }) => name);
  if (!missing.length) return [crowd.length === 1 ? 'You’re in.' : `${allOf(crowd.length)[0].toUpperCase()}${allOf(crowd.length).slice(1)} of you`, crowd.length === 1 ? 'Who’s next?' : 'are in'];
  if (missing.length === crowd.length) return ['Nobody’s in yet.', 'You go first'];
  if (!me.done) return others.length ? [`${listOf(crowd.filter(({ done }) => done).map(({ name }) => name))} ${crowd.length - missing.length === 1 ? 'is' : 'are'} in.`, 'You’re not'] : ['Everyone’s in', 'but you'];
  if (crowd.length === 2) return ['Just', `${others[0]} missing`];
  if (missing.length === crowd.length - 1) return ['You’re in first.', 'Now the others'];
  return ['Everyone but', listOf(others)];
}
