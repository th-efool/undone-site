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
 * The whole story, in seconds at its own pace. First every thing is met as she left it, one at a time; then a spare few
 * minutes at a time finishes them, one at a time. Only one thing can be read at any moment, always in the same place.
 */
const BEFORE = [1.5, 3.5, 5, 6.5, 8.1];
const AFTER = [12.1, 16.7, 18.9, 21.1, 23.3];
const GATHER = 0.6;
export type Line = 'pile' | 'waiting' | 'but' | 'end';
const SAID: [Line, number, number][] = [['pile', -1, BEFORE[0]], ['waiting', 8.5, 10.6], ['but', 10.8, AFTER[0]], ['end', 23.9, Infinity]];

/** When she has a few minutes: said just above her, before its spark leaves. Each one is a part of the talk. */
export const MINUTES = [
  { when: 'On the bus', at: 12.9, stars: [3, 4, 5] },
  { when: 'In a queue', at: 13.8, stars: [6, 7, 8] },
  { when: 'Before bed', at: 14.7, stars: [9, 10] },
];
/** How long a spark is on its way up. */
export const FLIGHT = 0.5;

/** Every star still to come, and when its spark arrives. */
export const COMING = THINGS.flatMap(({ stars }, thing) => stars.slice(STARTED).map((_, n) => {
  const star = n + STARTED;
  const part = MINUTES.find((minutes) => minutes.stars.includes(star))!;
  const at = thing
    ? AFTER[thing] + 0.65 + ((n + 1) / (stars.length - STARTED)) * 0.45
    : part.at + 0.25 + FLIGHT + part.stars.indexOf(star) * 0.07;
  return { thing, star, at };
}));

/** The places it comes to rest, how long it takes to get to each, and how much faster it may be pushed. */
export const READY = [0, 3, 10.2, 11.8, 16.2, 23.1, 25.5];
export const TIMES = READY.map((beat, index) => (index ? Math.round((beat - READY[index - 1]) * 1000) : 950));
export const FAST = [undefined, 1, 1.15, 1, 1.15, 1, 1];
/** With motion off, every single thing gets a step of its own, before and after. */
export const STEPS = [0, 3, 4.7, 6.2, 7.8, 10.2, 11.8, 16.2, 18.7, 20.9, 23.1, 25.5];

const ramp = (from: number, to: number, beat: number) => {
  const x = Math.min(1, Math.max(0, (beat - from) / (to - from)));
  return x * x * (3 - 2 * x);
};
/** Up over `GATHER` from `from`, down again from `to`. */
const during = (from: number, to: number, beat: number) => ramp(from, from + GATHER, beat) * (1 - ramp(to, to + GATHER, beat));
const turnOf = (round: number[], beat: number) => (beat < round[0] || beat >= round[THINGS.length] ? -1 : round.filter((at) => at <= beat).length - 1);

/** The whole picture at a beat. */
export function skyAt(beat: number) {
  const before = turnOf(BEFORE, beat);
  const after = turnOf(AFTER, beat);
  const told = Math.max(before, after);
  const since = beat - (after >= 0 ? AFTER[after] : BEFORE[Math.max(0, before)]);
  const lit = THINGS.map((_, index) => Math.min(STARTED, Math.max(0, Math.floor((beat - 0.1 - index * 0.2) / 0.08))));
  for (const { thing, at } of COMING) if (beat >= at) lit[thing] += 1;
  const done = lit.map((count, index) => count === THINGS[index].stars.length);
  return {
    line: SAID.find(([, from, to]) => beat >= from && beat < to)?.[0] ?? null,
    /** The second half of the waiting line, once the first has been read. */
    never: beat >= 9.1,
    told,
    /** What can be read of the thing being told: its name, then where it was left, then what became of it. */
    named: told >= 0 && since > 0.3,
    left: told >= 0 && since > (after > 0 ? 0.3 : 0.6),
    lit,
    done,
    minutes: MINUTES.findLast(({ at }) => beat >= at && beat < MINUTES[MINUTES.length - 1].at + 0.95)?.when ?? null,
    home: beat >= 23.9,
    /** How far each thing has come to the middle. */
    near: THINGS.map((_, index) => Math.max(during(BEFORE[index], BEFORE[index + 1], beat), during(AFTER[index], AFTER[index + 1], beat))),
    /** How far they have all come together, with nothing in the middle. */
    together: Math.max(1 - ramp(BEFORE[0], BEFORE[0] + GATHER, beat), during(BEFORE[4], AFTER[0], beat), ramp(AFTER[4], AFTER[4] + GATHER, beat)),
    /** The afternoon that never comes takes the light out of them. */
    gloom: ramp(9.2, 10.2, beat) * (1 - ramp(AFTER[4], AFTER[4] + 1, beat)) * (1 - 0.6 * ramp(10.8, 11.6, beat)),
    /** The first spare minutes, lit in her hands. */
    spark: ramp(11, 11.6, beat) * (1 - ramp(AFTER[4], AFTER[4] + GATHER, beat)),
  };
}
