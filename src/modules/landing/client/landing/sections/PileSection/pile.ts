/**
 * Four things she started and left, drawn as constellations in a 200 by 160 box. Only the first few stars of each are
 * out. Every spare few minutes lights one more, until the picture can be seen.
 */
export interface Thing {
  id: 'article' | 'talk' | 'book' | 'guitar';
  name: string;
  left: string;
  done: string;
  stars: [number, number][];
  /** Which stars are joined, by their place in `stars`. */
  lines: [number, number][];
}

const loop = (from: number, to: number): [number, number][] => Array.from({ length: to - from + 1 }, (_, n) => [from + n, n === to - from ? from : from + n + 1]);

/** In the order they get finished, the shortest first. */
export const THINGS: Thing[] = [
  {
    id: 'article',
    name: 'The article everyone sent her',
    left: 'still open in a tab',
    done: 'read, tab closed',
    stars: [[50, 12], [124, 12], [154, 42], [154, 150], [50, 150], [124, 42], [72, 74], [132, 74], [72, 100], [132, 100], [72, 126], [108, 126]],
    lines: [...loop(0, 4), [1, 5], [5, 2], [6, 7], [8, 9], [10, 11]],
  },
  {
    id: 'talk',
    name: 'That two-hour talk',
    left: 'stopped at minute 9',
    done: 'watched to the end',
    stars: [[14, 20], [100, 14], [186, 20], [186, 118], [100, 122], [14, 118], [80, 44], [80, 92], [126, 68], [64, 150], [136, 150]],
    lines: [...loop(0, 5), ...loop(6, 8), [4, 9], [4, 10], [9, 10]],
  },
  {
    id: 'book',
    name: 'The book from her birthday',
    left: 'stopped on page 12',
    done: 'read to the last page',
    stars: [[100, 42], [58, 24], [12, 36], [12, 124], [58, 112], [100, 132], [142, 112], [188, 124], [188, 36], [142, 24], [36, 60], [76, 64], [124, 64], [164, 60]],
    lines: [...loop(0, 9), [0, 5], [10, 11], [12, 13]],
  },
  {
    id: 'guitar',
    name: 'Learn the guitar',
    left: 'stopped at lesson 2',
    done: 'plays her first song',
    stars: [[178, 27], [169, 15], [146, 35], [97, 69], [73, 63], [60, 83], [32, 84], [18, 105], [23, 130], [45, 142], [70, 136], [80, 110], [102, 104], [104, 79], [152, 43], [39, 105], [52, 123]],
    lines: [...loop(0, 14), [15, 16]],
  },
];

/** Stars already out when we find the pile. */
export const STARTED = 3;
const FROM = 0.27;
const TO = 0.86;

/** Every star still to come, in the order it lights. */
export const COMING = THINGS.flatMap(({ stars }, thing) => stars.slice(STARTED).map((_, n) => ({
  thing,
  star: n + STARTED,
  at: FROM + ((thing + ((n + 1) / (stars.length - STARTED)) * 0.82) / THINGS.length) * (TO - FROM),
})));

export type Part = 'pile' | 'minutes' | 'done';

/** The whole picture at a place on the scroll. */
export function pileAt(p: number): { lit: number[]; part: Part } {
  const lit = THINGS.map(() => STARTED);
  for (const { thing, at } of COMING) if (p >= at) lit[thing] += 1;
  const done = lit.every((count, thing) => count === THINGS[thing].stars.length);
  return { lit, part: done ? 'done' : p < FROM - 0.05 ? 'pile' : 'minutes' };
}
