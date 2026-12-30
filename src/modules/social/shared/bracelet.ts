/** So many beads close a bracelet, and the next one begins. */
export const BEADS = 26;
export const WORD_LENGTH = 8;
/** `dot`: both did their day. `flower`: and one cheered. `star`: they sat side by side. `heart`: they kept a promise. */
export type BeadKind = 'dot' | 'flower' | 'star' | 'heart';
export interface Bead { day: string; kind: BeadKind; /** Who cheered: me, or the friend. */ by?: 'me' | 'them' }
export interface Bracelet {
  /** The one they are making. */
  beads: Bead[];
  /** The newest finished ones, each as the kinds of its beads, and how many there are in all. */
  closed: BeadKind[][];
  finished: number;
  word: string;
}
const KEPT = 6;

/** One bead for each day that was theirs, and the best of what happened that day decides which. */
export function beadsOf({ both, evenings, promises, cheers }: { both: string[]; evenings: string[]; promises: string[]; cheers: { day: string; by: 'me' | 'them' }[] }): Bead[] {
  const [stars, hearts] = [new Set(evenings), new Set(promises)];
  return [...new Set([...both, ...evenings, ...promises])].sort().map((day): Bead => {
    if (hearts.has(day)) return { day, kind: 'heart' };
    if (stars.has(day)) return { day, kind: 'star' };
    const cheer = cheers.find((one) => one.day === day);
    return cheer ? { day, kind: 'flower', by: cheer.by } : { day, kind: 'dot' };
  });
}
/** Cuts them into bracelets. One that closed today is still on for the rest of the day. */
export function wear(beads: Bead[], word: string | null, today: string): Bracelet {
  const full = Math.floor(beads.length / BEADS);
  const fresh = full > 0 && beads.length % BEADS === 0 && beads.at(-1)!.day >= today;
  const finished = fresh ? full - 1 : full;
  return {
    beads: beads.slice(finished * BEADS), finished, word: word ?? '',
    closed: Array.from({ length: finished }, (_, index) => beads.slice(index * BEADS, (index + 1) * BEADS).map(({ kind }) => kind)).slice(-KEPT).reverse(),
  };
}
/** Capitals, digits and two marks, so that it fits on beads. */
export const cleanWord = (word: string) => [...word.normalize('NFC').toUpperCase()].filter((letter) => /[\p{L}\p{N}!?]/u.test(letter)).slice(0, WORD_LENGTH).join('');
