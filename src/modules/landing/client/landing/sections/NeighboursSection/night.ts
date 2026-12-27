/**
 * One night at one building. A lit window means somebody is at it. The picture says it all by itself: her light, then her
 * friends', then everybody's. How it works is there for whoever wants to know, behind three buttons.
 */
export type Who = 'cook' | 'her' | 'bed';
/** From left to right, or from top to bottom in the hand. */
export const FRIENDS: Who[] = ['cook', 'her', 'bed'];

/** What happens by itself, once: her light, she asks, her friends come, everybody is there, and it rests. Milliseconds after it comes into view. */
export const ASKS = 1;
export const FRIENDS_IN = 2;
export const ALL_IN = 3;
export const REST = 4;
export const STEPS = [500, 1400, 2300, 3700];

export type How = 'link' | 'chat' | 'room';
/** Everything they say, and what makes them say it: a step of the evening, or a button. */
export const SAID: { who: Who; text: string; on: How | [from: number, to: number] }[] = [
  { who: 'her', text: 'Come do this one with me?', on: [ASKS, ALL_IN] },
  { who: 'cook', text: 'I’m in!', on: [FRIENDS_IN, REST] },
  { who: 'bed', text: 'Me too!', on: [FRIENDS_IN, REST] },
  { who: 'her', text: 'Wait, why does the ring glow?', on: 'chat' },
  { who: 'bed', text: 'Hot gas, going nearly as fast as light!', on: 'chat' },
];
export const says = (on: (typeof SAID)[number]['on'], step: number, open: How | null) =>
  (typeof on === 'string' ? on === open : !open && step >= on[0] && step < on[1]);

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

/** When a neighbour's light comes on, from 0 to 1. */
export const rankOf = (index: number) => ((index * 5) % NEIGHBOURS.length) / NEIGHBOURS.length;
