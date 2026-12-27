/**
 * The pieces around her and the moments she is in. The orders are not made up: they are what
 * `generateFeed`, the engine behind `/play`, answers when it is told one more thing at a time.
 * `__tests__/pieces.test.ts` runs the engine again and fails if this table and the engine ever part ways.
 */
export type Kind = 'Video' | 'Book' | 'Article';

export interface Piece {
  title: string;
  kind: Kind;
  minutes: number;
  /** What the piece was cut from. */
  from: string;
  /** 0 to 1 each: how hard, how much it needs your eyes, how unusual, how much it leans on what came before, how lively. */
  hard: number;
  eyes: number;
  odd: number;
  leans: number;
  lively: number;
}

/** In the order they lie in `pieces.webp`, five to a row. */
export const PIECES: Piece[] = [
  { title: 'What a prism does to light', kind: 'Video', minutes: 8, from: 'light', hard: 0.85, eyes: 0.8, odd: 0.35, leans: 0.75, lively: 0.6 },
  { title: 'The woman who measured the sky', kind: 'Book', minutes: 8, from: 'book', hard: 0.35, eyes: 0.06, odd: 0.55, leans: 0.25, lively: 0.45 },
  { title: 'Finding a truly dark sky', kind: 'Video', minutes: 4, from: 'stars', hard: 0.2, eyes: 0.55, odd: 0.4, leans: 0.15, lively: 0.5 },
  { title: 'How Saturn got its rings', kind: 'Video', minutes: 7, from: 'planets', hard: 0.5, eyes: 0.75, odd: 0.5, leans: 0.4, lively: 0.6 },
  { title: 'The night they found the plate', kind: 'Video', minutes: 9, from: 'stars', hard: 0.4, eyes: 0.35, odd: 0.65, leans: 0.35, lively: 0.4 },
  { title: 'How a comet gets its tail', kind: 'Article', minutes: 5, from: 'paper', hard: 0.6, eyes: 0.45, odd: 0.45, leans: 0.4, lively: 0.35 },
  { title: 'Why the stars seem to turn', kind: 'Video', minutes: 6, from: 'stars', hard: 0.55, eyes: 0.8, odd: 0.35, leans: 0.5, lively: 0.5 },
  { title: 'How far away is a star?', kind: 'Video', minutes: 4, from: 'light', hard: 0.35, eyes: 0.55, odd: 0.4, leans: 0.1, lively: 0.75 },
  { title: 'Why is the night dark?', kind: 'Article', minutes: 5, from: 'articles', hard: 0.45, eyes: 0.25, odd: 0.85, leans: 0.15, lively: 0.4 },
  { title: 'Listening for someone else', kind: 'Video', minutes: 9, from: 'articles', hard: 0.45, eyes: 0.3, odd: 0.8, leans: 0.3, lively: 0.45 },
  { title: 'The storm bigger than Earth', kind: 'Video', minutes: 5, from: 'planets', hard: 0.35, eyes: 0.7, odd: 0.6, leans: 0.2, lively: 0.85 },
  { title: 'Standing beside a black hole', kind: 'Video', minutes: 7, from: 'holes', hard: 0.6, eyes: 0.5, odd: 0.95, leans: 0.25, lively: 0.6 },
  { title: 'Where stars are born', kind: 'Video', minutes: 8, from: 'stars', hard: 0.6, eyes: 0.75, odd: 0.55, leans: 0.55, lively: 0.55 },
  { title: 'What the Sun is doing right now', kind: 'Video', minutes: 6, from: 'light', hard: 0.7, eyes: 0.7, odd: 0.45, leans: 0.6, lively: 0.7 },
  { title: 'What Saturn’s rings are made of', kind: 'Book', minutes: 6, from: 'book', hard: 0.4, eyes: 0.15, odd: 0.45, leans: 0.45, lively: 0.35 },
  { title: 'A rock that fell from Mars', kind: 'Video', minutes: 5, from: 'planets', hard: 0.4, eyes: 0.6, odd: 0.7, leans: 0.2, lively: 0.6 },
  { title: 'How a galaxy holds together', kind: 'Video', minutes: 9, from: 'holes', hard: 0.92, eyes: 0.72, odd: 0.4, leans: 0.85, lively: 0.6 },
  { title: 'A day on Mars', kind: 'Video', minutes: 6, from: 'planets', hard: 0.3, eyes: 0.65, odd: 0.5, leans: 0.2, lively: 0.65 },
  { title: 'What an eclipse feels like', kind: 'Video', minutes: 4, from: 'light', hard: 0.25, eyes: 0.65, odd: 0.6, leans: 0.1, lively: 0.8 },
  { title: 'Point it here first', kind: 'Video', minutes: 7, from: 'stars', hard: 0.4, eyes: 0.8, odd: 0.3, leans: 0.35, lively: 0.55 },
];

/** Something about her moment that rules pieces out. `tick` is the same said of the piece that is left. */
export interface Reason { says: string; tick: string; fits: (piece: Piece, done: boolean) => boolean }

export interface Moment {
  id: 'dishes' | 'rotten' | 'sleep' | 'sunday';
  name: string;
  /** Why this one: each reason leaves fewer pieces standing, until one is left. */
  why: Reason[];
  /** What the engine is told. */
  hour: number;
  channel: 'listen' | 'spark' | 'explore' | 'deep_dive';
  done: number[];
  /** Best first: knowing only the hour, then the mood too, then what is already done. */
  orders: [number[], number[], number[]];
}

export const MOMENTS: Moment[] = [
  {
    id: 'dishes',
    name: 'Hands full of dishes',
    why: [
      { says: 'Her hands are wet.', tick: 'Hands free', fits: ({ eyes }) => eyes <= 0.3 },
      { says: 'Nothing she’s already heard.', tick: 'New to her', fits: (_, done) => !done },
      { says: 'She’s halfway through this book.', tick: 'Next in her book', fits: ({ kind }) => kind === 'Book' },
    ],
    hour: 19,
    channel: 'listen',
    done: [1],
    orders: [
      [3, 12, 13, 6, 5, 4, 17, 19, 0, 14, 15, 7, 10, 9, 1, 2, 16, 18, 11, 8],
      [1, 9, 14, 8, 4, 11, 5, 15, 7, 2, 17, 18, 10, 13, 16, 12, 3, 6, 0, 19],
      [14, 9, 4, 8, 11, 5, 15, 7, 2, 17, 18, 10, 13, 16, 12, 3, 6, 0, 19],
    ],
  },
  {
    id: 'rotten',
    name: 'Home from a rotten day',
    why: [
      { says: 'Rotten day. Nothing hard.', tick: 'Easy', fits: ({ hard }, done) => hard <= 0.4 && !done },
      { says: 'She’s tired. Nothing slow.', tick: 'Lively', fits: ({ lively }) => lively >= 0.6 },
      { says: 'It has to take her mind off things.', tick: 'Far from work', fits: ({ lively }) => lively > 0.8 },
    ],
    hour: 18,
    channel: 'spark',
    done: [1, 14],
    orders: [
      [3, 12, 13, 6, 5, 4, 17, 19, 0, 14, 15, 7, 10, 9, 1, 2, 16, 18, 11, 8],
      [10, 18, 15, 7, 8, 11, 2, 17, 9, 3, 4, 1, 12, 13, 5, 19, 14, 6, 0, 16],
      [10, 18, 15, 7, 8, 11, 2, 17, 9, 3, 4, 13, 12, 5, 19, 0, 6, 16],
    ],
  },
  {
    id: 'sleep',
    name: 'Awake at two in the morning',
    why: [
      { says: 'Two in the morning. Nothing loud.', tick: 'Quiet', fits: ({ lively }, done) => lively <= 0.5 && !done },
      { says: 'Too tired for anything hard.', tick: 'Not hard', fits: ({ hard }) => hard <= 0.5 },
      { says: 'But her mind is wandering.', tick: 'Something to wonder about', fits: ({ odd }) => odd >= 0.7 },
    ],
    hour: 2,
    channel: 'explore',
    done: [1, 14, 10, 11, 8],
    orders: [
      [4, 9, 3, 12, 5, 14, 15, 1, 11, 8, 6, 13, 17, 19, 10, 7, 2, 0, 16, 18],
      [11, 8, 15, 9, 4, 18, 10, 1, 17, 12, 3, 5, 14, 7, 2, 13, 6, 16, 19, 0],
      [9, 15, 4, 18, 17, 12, 3, 5, 7, 2, 13, 6, 16, 19, 0],
    ],
  },
  {
    id: 'sunday',
    name: 'A slow Sunday',
    why: [
      { says: 'No rush today. It can take its time.', tick: 'Takes its time', fits: ({ minutes }, done) => minutes >= 8 && !done },
      { says: 'She’s wide awake. It can be hard.', tick: 'A real challenge', fits: ({ hard }) => hard >= 0.8 },
      { says: 'And she’s seen what leads up to it.', tick: 'She’s ready for it', fits: ({ leans }) => leans >= 0.85 },
    ],
    hour: 9,
    channel: 'deep_dive',
    done: [1, 14, 10, 11, 8, 9],
    orders: [
      [13, 12, 3, 5, 6, 0, 4, 16, 14, 19, 15, 9, 17, 7, 10, 1, 11, 2, 8, 18],
      [16, 0, 13, 12, 5, 6, 11, 3, 9, 4, 8, 15, 14, 19, 10, 1, 7, 17, 18, 2],
      [16, 0, 13, 12, 5, 6, 3, 4, 15, 19, 7, 17, 18, 2],
    ],
  },
];

/** Which pieces still fit once the first `reasons` of them are known. */
export const fitting = ({ why, done }: Moment, reasons: number) =>
  PIECES.map((piece, index) => why.slice(0, reasons).every(({ fits }) => fits(piece, done.includes(index))));

/** What comes on for a moment. */
export const pieceFor = (moment: Moment) => PIECES[moment.orders[2][0]];

/** The page that is read to her over the dishes. */
export const PAGE = {
  title: 'What Saturn’s rings are made of',
  text: ['Mostly water ice. Some pieces are as small as a grain of sand, and a few are as large as a house.', 'From far away they look solid. Up close there are countless pieces, each on its own way around.', 'They are wider than twenty Earths side by side, and thinner than most streets are long.'],
};

/** Three rings around her. A better match sits closer. */
const RINGS = [{ seats: 6, turn: 30 }, { seats: 6, turn: 0 }, { seats: 8, turn: 22 }];
const home = (piece: number) => (piece * 137.5) % 360;

/** Where every piece circles her in a moment, in degrees. */
export function places(moment: Moment): { ring: number; angle: number; done: boolean }[] {
  const line = [...moment.orders[2], ...moment.done];
  const out: { ring: number; angle: number; done: boolean }[] = [];
  let from = 0;
  RINGS.forEach(({ seats, turn }, ring) => {
    // Inside a ring everyone keeps to their own side, so nobody has to cross to the far side.
    line.slice(from, from + seats).sort((a, b) => home(a) - home(b)).forEach((piece, seat) => {
      out[piece] = { ring: ring + 1, angle: turn + (seat * 360) / seats, done: moment.done.includes(piece) };
    });
    from += seats;
  });
  return out;
}

/** Where the picked one stops: in front of her, a little to the right. */
export const FRONT = 62;

/** How far the windows still turn, from `angle`, until `piece` is in front. Never less than a third of a round, so it reads as a search. */
export function turnTo(moment: Moment, piece: number, angle: number): number {
  const by = (((FRONT - places(moment)[piece].angle - angle) % 360) + 360) % 360;
  return by < 120 ? by + 360 : by;
}
