import { ramp } from '../ramp';

/**
 * Two weeks at one building. A lit window means somebody is at it. Alone, her light is off by Thursday. The next week she sends
 * her friends the link, and on Thursday every light is on. Everything on screen follows one number, the beat.
 */
export const LINES = [
  ['Learning on your own,', 'it’s easy to stop.'],
  ['By Thursday,', 'her light is off.'],
  ['So this time', 'she sends her friends the link.'],
  ['Same rabbit hole.', 'Everyone in their own minutes.'],
  ['Stuck on something?', 'Somebody’s just been there.'],
  ['The night she’d have skipped,', 'somebody’s waiting.'],
  ['Thursday again,', 'and every light is on.'],
];
/** What the headline above says, from which beat on. */
const LINE_FROM = [0, 0.8, 1.15, 2.3, 3.35, 4.2, 5.7];
const DAYS: [from: number, day: string][] = [
  [0, 'Monday'], [0.32, 'Tuesday'], [0.56, 'Wednesday'], [0.8, 'Thursday'],
  [1.15, 'The next Monday'], [2.3, 'Tuesday'], [3.35, 'Wednesday'], [4.2, 'Thursday'], [5.7, 'Nine o’clock, in the study room'],
];

/** The three friends, from left to right, or from top to bottom in the hand. */
export type Who = 'cook' | 'her' | 'bed';
export const FRIENDS: Who[] = ['cook', 'her', 'bed'];
/** The same link, met in each one's own spare minutes. */
export const PIECES: Record<Who, { kind: 'article' | 'video' | 'book'; title: string; text: string; when: string }> = {
  cook: { kind: 'article', title: 'Why is the night dark?', text: 'If the stars went on forever, every patch of sky would end in one.', when: '5 min while it simmers' },
  her: { kind: 'video', title: 'Falling into a black hole', text: '“And this is what you’d see, falling in.”', when: '7 min on the sofa' },
  bed: { kind: 'book', title: 'The woman who measured the sky', text: 'She noticed that some stars blinked, and that the brighter ones blinked more slowly.', when: '4 min before sleep' },
};
/** Everything they say to each other, and when. `next` makes it something to press; in the hand there is no room for `wide`. */
export const SAID: { who: Who; text: string; from: number; to: number; next?: boolean; wide?: boolean }[] = [
  { who: 'her', text: 'Just one more!', from: 0, to: 0.3 },
  { who: 'her', text: 'Maybe tomorrow.', from: 0.56, to: 0.8 },
  { who: 'cook', text: 'Oh, I’m in!', from: 1.86, to: 2.16 },
  { who: 'bed', text: 'Me too!', from: 1.93, to: 2.16 },
  { who: 'her', text: 'Wait, why does the ring glow?', from: 3.45, to: 4.14 },
  { who: 'cook', text: 'Hot gas, going nearly as fast as light!', from: 3.64, to: 4.14 },
  { who: 'bed', text: 'No spoilers! I’m still on the stars.', from: 3.82, to: 4.14 },
  { who: 'cook', text: 'Study room’s open. 25 minutes?', from: 4.44, to: 5.12, next: true },
  { who: 'bed', text: 'Saved you a seat.', from: 4.58, to: 5.12, wide: true },
  { who: 'her', text: 'OK, OK. Coming!', from: 4.9, to: 5.12 },
];

/** The neighbours: a cell of `windows.webp`, what they are at, and their place (column, floor) on a wide wall and in the hand. */
export const NEIGHBOURS: { cell: number; goal: string; wide: [number, number]; hand: [number, number] }[] = [
  { cell: 0, goal: 'Guitar, finally', wide: [0, 0], hand: [0, 0] },
  { cell: 1, goal: 'Finding Saturn', wide: [1, 0], hand: [2, 3] },
  { cell: 2, goal: 'Better bread', wide: [2, 0], hand: [2, 0] },
  { cell: 3, goal: 'Painting trees', wide: [3, 0], hand: [2, 2] },
  { cell: 10, goal: 'Left hand only', wide: [4, 0], hand: [0, 2] },
  { cell: 5, goal: 'Chess openings', wide: [0, 1], hand: [0, 1] },
  { cell: 8, goal: 'Keep ferns alive', wide: [4, 1], hand: [2, 1] },
  { cell: 6, goal: 'Exam on Friday', wide: [0, 2], hand: [1, 3] },
  { cell: 4, goal: 'The moon up close', wide: [1, 2], hand: [0, 3] },
  { cell: 11, goal: 'Spanish, together', wide: [2, 2], hand: [1, 4] },
  { cell: 7, goal: 'Names of the stars', wide: [3, 2], hand: [0, 4] },
  { cell: 9, goal: 'Jupiter’s moons', wide: [4, 2], hand: [2, 4] },
];

/** Where it comes to rest, and how long it takes to get to each, in milliseconds. */
export const READY = [0.08, 1, 2, 3, 4, 5, 6.2];
export const TIMES = [950, 2300, 2500, 1700, 2100, 2900, 2700];

export function houseAt(beat: number) {
  const on = (from: number, to: number) => beat >= from && beat < to;
  return {
    line: LINE_FROM.filter((from) => beat >= from).length - 1,
    day: DAYS.filter(([from]) => beat >= from).at(-1)![1],
    /** 0 is the whole building, 1 the three friends. */
    zoom: ramp(beat, 1.1, 1.62) - ramp(beat, 5.2, 5.78),
    /** Her lamp: a little less every evening, out, on again, and out once more until they call. */
    lamp: 1 - 0.3 * ramp(beat, 0.3, 0.4) - 0.35 * ramp(beat, 0.54, 0.64) - 0.35 * ramp(beat, 0.78, 0.92)
      + ramp(beat, 1.28, 1.42) - ramp(beat, 4.2, 4.34) + ramp(beat, 4.76, 4.88),
    asleep: on(0.64, 1.24) || on(4.29, 4.8),
    link: on(1.58, 2.16),
    /** The light the link sends along the wall. Their windows come on when it gets there. */
    thread: ramp(beat, 1.7, 1.86) - ramp(beat, 5.12, 5.22),
    friends: beat >= 1.84,
    pieces: FRIENDS.map((_, index) => on(2.36 + index * 0.14, 3.2)),
    chat: on(3.5, 4.14),
    said: SAID.map(({ from, to }) => on(from, to)),
    /** The timer of the study room: it appears between them, and then hangs over the whole building. */
    dial: ramp(beat, 4.62, 4.78),
    rise: ramp(beat, 5.2, 5.78),
    /** Neighbours with a lower rank have their light on. */
    wave: (beat - 5.42) / 0.46,
    goals: beat >= 5.92,
  };
}
export const rankOf = (index: number) => ((index * 5) % NEIGHBOURS.length) / NEIGHBOURS.length;
