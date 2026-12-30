/**
 * One building at night. Everybody is in a room of their own, with a feed of their own, and still they get through it together.
 * A lit window means somebody is at it. Never show people sending each other pieces: pieces are not for sharing.
 */
export type Who = 'cook' | 'her' | 'bed';
/** From left to right, or from top to bottom in the hand. What each is into: the same thing, each from another side. */
export const FRIENDS: { who: Who; into: string }[] = [
  { who: 'cook', into: 'Why night is dark' },
  { who: 'her', into: 'Black holes' },
  { who: 'bed', into: 'Measuring stars' },
];

export type How = 'nudge' | 'goal' | 'people' | 'notes';

/** One friend is missing, another says so, and the light comes on. The first plays by itself. The words are the app's own (`social/shared/nudges.ts`). */
export const NUDGES: { from: Who; to: Who; text: string; back: string }[] = [
  { from: 'cook', to: 'her', text: 'Everyone else is done. I said you were parking.', back: 'Parked. I’m here.' },
  { from: 'her', to: 'bed', text: 'We kept your seat warm. It’s getting weird. Please come back.', back: 'OK, OK. One small piece.' },
  { from: 'bed', to: 'cook', text: 'I did mine and now I’m unbearable about it. Come and join me.', back: 'Fine. Stirring with one hand.' },
];
/** Steps of a nudge, or of a goal: before, what is said, and what comes of it. Milliseconds. */
export const SAID = 1;
export const DONE = 2;
export const STEPS = [600, 2500];
/** How long the first one stays once it is over. */
export const STAY = 2300;

/** Five days each, as the app counts a week's goal. Her last one is what it hangs on. */
export const GOAL = { title: '30 minutes a day, this week', days: 5 };
export const NOTE = {
  by: 'From someone who finished',
  title: 'Black holes, the short version',
  lines: ['The bright ring is only hot gas.', 'Don’t skip the part about light.', 'I did. I had to go back.'],
};

/** The neighbours: a cell of `windows.webp`, what they are at, and their place (column, floor) on a wide wall and in the hand. `space`: the same as the three. */
export const NEIGHBOURS: { cell: number; goal: string; space?: true; wide: [number, number]; hand: [number, number] }[] = [
  { cell: 0, goal: 'Guitar, finally', wide: [0, 0], hand: [0, 0] },
  { cell: 1, goal: 'Finding Saturn', space: true, wide: [1, 0], hand: [0, 1] },
  { cell: 2, goal: 'Better bread', wide: [2, 0], hand: [2, 0] },
  { cell: 7, goal: 'Names of the stars', space: true, wide: [3, 0], hand: [2, 2] },
  { cell: 10, goal: 'Left hand only', wide: [4, 0], hand: [0, 3] },
  { cell: 5, goal: 'Chess openings', wide: [0, 1], hand: [1, 3] },
  { cell: 9, goal: 'Jupiter’s moons', space: true, wide: [4, 1], hand: [2, 1] },
  { cell: 6, goal: 'Exam on Friday', wide: [0, 2], hand: [2, 3] },
  { cell: 4, goal: 'The moon up close', space: true, wide: [1, 2], hand: [0, 2] },
  { cell: 11, goal: 'Spanish, together', wide: [2, 2], hand: [1, 4] },
  { cell: 3, goal: 'Painting trees', wide: [3, 2], hand: [0, 4] },
  { cell: 8, goal: 'Keep ferns alive', wide: [4, 2], hand: [2, 4] },
];
