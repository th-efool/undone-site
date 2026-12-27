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

/** In the order they are told. The talk leads: two hours that fit into a bus ride, a queue and a bedtime explain the rest. */
export const THINGS: Thing[] = [
  {
    id: 'talk',
    name: 'That two-hour talk',
    left: 'stopped at minute 9',
    done: 'watched to the end',
    stars: [[14, 20], [100, 14], [186, 20], [186, 118], [100, 122], [14, 118], [80, 44], [80, 92], [126, 68], [64, 150], [136, 150]],
    lines: [...loop(0, 5), ...loop(6, 8), [4, 9], [4, 10], [9, 10]],
  },
  {
    id: 'article',
    name: 'The article everyone sent her',
    left: 'still open in a tab',
    done: 'read, tab closed',
    stars: [[50, 12], [124, 12], [154, 42], [154, 150], [50, 150], [124, 42], [72, 74], [132, 74], [72, 100], [132, 100], [72, 126], [108, 126]],
    lines: [...loop(0, 4), [1, 5], [5, 2], [6, 7], [8, 9], [10, 11]],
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

/**
 * The whole story, in seconds at its own pace. Things are met as she left them, then finished a spare few minutes at a
 * time. Both rounds have two turns: the talk alone, then the other three side by side.
 */
const BEFORE = [1.5, 3.5, 6.3];
const AFTER = [10.5, 15.1, 18.7];
/** Whose turn a thing is told in. */
export const turnOf = (thing: number) => Math.min(thing, 1);
const GATHER = 0.6;
export type Line = 'pile' | 'waiting' | 'but' | 'end';
const SAID: [Line, number, number][] = [['pile', -1, BEFORE[0]], ['waiting', 6.7, 8.8], ['but', 9, AFTER[0]], ['end', 19.3, Infinity]];

/** When she has a few minutes: said just above her, before its spark leaves. Each one is a part of the talk. */
export const MINUTES = [
  { when: 'On the bus', at: 11.3, stars: [3, 4, 5] },
  { when: 'In a queue', at: 12.2, stars: [6, 7, 8] },
  { when: 'Before bed', at: 13.1, stars: [9, 10] },
];
/** How long a spark is on its way up. */
export const FLIGHT = 0.5;

/** Every star still to come, and when its spark arrives. */
export const COMING = THINGS.flatMap(({ stars }, thing) => stars.slice(STARTED).map((_, n) => {
  const star = n + STARTED;
  const part = MINUTES.find((minutes) => minutes.stars.includes(star))!;
  const at = thing
    ? AFTER[1] + 0.65 + (thing - 1) * 0.3 + ((n + 1) / (stars.length - STARTED)) * 0.7
    : part.at + 0.25 + FLIGHT + part.stars.indexOf(star) * 0.07;
  return { thing, star, at };
}));

/** The places it comes to rest, how long it takes to get to each, and how much faster it may be pushed. */
export const READY = [0, 3, 5.9, 8.4, 14.6, 18.3, 20.9];
export const TIMES = READY.map((beat, index) => (index ? Math.round((beat - READY[index - 1]) * 1000) : 950));
export const FAST = [undefined, 1, 1, 1, 1.15, 1, 1];
/** With motion off, every line gets a step of its own. */
export const STEPS = [0, 3, 5.9, 8.4, 9.8, 14.6, 18.3, 20.9];

const ramp = (from: number, to: number, beat: number) => {
  const x = Math.min(1, Math.max(0, (beat - from) / (to - from)));
  return x * x * (3 - 2 * x);
};
/** Up over `GATHER` from `from`, down again from `to`. */
const during = (from: number, to: number, beat: number) => ramp(from, from + GATHER, beat) * (1 - ramp(to, to + GATHER, beat));
const turnAt = (round: number[], beat: number) => (beat >= round[2] ? -1 : round.filter((at) => at <= beat).length - 1);

/** The whole picture at a beat. */
export function skyAt(beat: number) {
  const before = turnAt(BEFORE, beat);
  const after = turnAt(AFTER, beat);
  const told = Math.max(before, after);
  const since = beat - (after >= 0 ? AFTER[after] : BEFORE[Math.max(0, before)]);
  const lit = THINGS.map((_, index) => Math.min(STARTED, Math.max(0, Math.floor((beat - 0.1 - index * 0.2) / 0.08))));
  for (const { thing, at } of COMING) if (beat >= at) lit[thing] += 1;
  const done = lit.map((count, index) => count === THINGS[index].stars.length);
  return {
    line: SAID.find(([, from, to]) => beat >= from && beat < to)?.[0] ?? null,
    /** The second half of the waiting line, once the first has been read. */
    never: beat >= 7.3,
    /** The turn being told, or -1. */
    told,
    /** What can be read of the things being told: the name, then where it was left, then what became of it. */
    named: told >= 0 && since > 0.3,
    left: told >= 0 && since > (after > 0 ? 0.3 : 0.6),
    lit,
    done,
    minutes: MINUTES.findLast(({ at }) => beat >= at && beat < MINUTES[MINUTES.length - 1].at + 0.95)?.when ?? null,
    home: beat >= 19.3,
    /** How far each thing has come to the place where it is told. */
    near: THINGS.map((_, index) => Math.max(...[BEFORE, AFTER].map((round) => during(round[turnOf(index)], round[turnOf(index) + 1], beat)))),
    /** How far they have all come together, with nothing being told. */
    together: Math.max(1 - ramp(BEFORE[0], BEFORE[0] + GATHER, beat), during(BEFORE[2], AFTER[0], beat), ramp(AFTER[2], AFTER[2] + GATHER, beat)),
    /** The afternoon that never comes takes the light out of them. */
    gloom: ramp(7.4, 8.4, beat) * (1 - ramp(AFTER[2], AFTER[2] + 1, beat)) * (1 - 0.6 * ramp(9, 9.8, beat)),
    /** The first spare minutes, lit in her hands. */
    spark: ramp(9.2, 9.8, beat) * (1 - ramp(AFTER[2], AFTER[2] + GATHER, beat)),
  };
}
