/**
 * One lecture, shown twice. First from the beginning, so the hall empties before it gets good. Then on Undone, which opens
 * with the good part, so everyone stays, asks, and ends up having seen all of it. Everything on screen follows one number, the
 * beat, so the words, the screen and the people cannot disagree.
 */
export const LECTURE = { title: 'Black holes, from the beginning', seconds: 7440 };
/** The strip under the words: the lecture cut into this many parts. */
export const PARTS = 20;

/** The lecture from the beginning. `until` is a share of the two hours. */
export const REEL = [
  { until: 0.06, image: 'after/lecture', says: '“Before we begin, a little about me.”' },
  { until: 0.16, image: 'after/lecture', says: '“So. What do we mean when we say ‘space’?”' },
  { until: 0.34, image: 'after/lecture', says: '“Which brings us to slide nine.”' },
  { until: 0.575, image: 'after/lecture', says: '“I’ll skip this bit. Actually, no, I won’t.”' },
  { until: 2, image: 'day/clip-blackhole', says: '“And this is what you’d see, falling in.”' },
];

/** The same lecture on Undone: where in the two hours each bit is from, and what someone in the hall wants to know after it. */
export const BITS = [
  { title: 'Falling into a black hole', minutes: 7, second: 4360, image: 'day/clip-blackhole', says: '“And this is what you’d see, falling in.”', asks: 'Why can’t light get out?' },
  { title: 'Why light can’t get out', minutes: 5, second: 2880, image: 'after/bit-light', says: '“Past the edge, every way leads down. Even for light.”', asks: 'What would it do to me?' },
  { title: 'What it would do to you', minutes: 4, second: 5460, image: 'after/bit-falls', says: '“Your feet fall faster than your head. So you stretch.”', asks: 'How does one even start?' },
  { title: 'How a black hole starts', minutes: 6, second: 1260, image: 'after/bit-slide', says: '“A star burns out, and falls in on itself.”', asks: 'Oh! Now it all makes sense.' },
];
export const partOf = (second: number) => Math.floor((second / LECTURE.seconds) * PARTS);

export const LINES = [
  ['Two hours on black holes.', 'Everyone’s here for it.'],
  ['It starts with slide one.', 'So people start to leave.'],
  ['The good part is an hour in.', 'Nobody’s left to see it.'],
  ['Undone opens', 'with the good part.'],
  ['Now you want to know more.', 'So you keep going.'],
  ['And that’s the whole lecture.', 'Everyone stayed.'],
];
/** What people say on their way out: the seat they get up from, and when. */
export const LEAVING = [
  { says: 'Is it nearly over?', from: 0.62, to: 1.12, side: -1 },
  { says: 'I’ll finish it later.', from: 0.8, to: 1.4, side: 1 },
];

/** Rows from the screen back to us, long enough for a very wide window. `who` is a place in `audience.webp`. */
const WHO = [
  [6, 0, 9, 2, 7, 10, 0, 5, 8, 1, 9, 4, 3, 7, 5, 2],
  [8, 3, 6, 1, 3, 9, 4, 2, 10, 5, 7, 0, 9],
  [10, 4, 5, 0, 8, 7, 1, 6, 3, 9, 2],
];
/** `rank` is the order in which they have had enough: here and there, never row by row. */
export const ROWS = WHO.map((row, line) => row.map((who, seat) => ({
  who, at: WHO.slice(0, line).flat().length + seat, side: seat < row.length / 2 ? -1 : 1, rank: ((seat * 5 + line * 3) % 11) / 11,
})));

/** Where it comes to rest: the full hall, the first to leave, the empty hall, then Undone and three questions. */
export const READY = [0.08, 1, 2, 3.25, 4.25, 5.25, 6.3];
export const LAST = READY[READY.length - 1];
/** How long it takes to get to each, in milliseconds. */
export const TIMES = [950, 1500, 2700, 2700, 1900, 1900, 2400];

const clamp = (x: number) => Math.min(1, Math.max(0, x));
export const ramp = (x: number, from: number, to: number) => { const y = clamp((x - from) / (to - from)); return y * y * (3 - 2 * y); };

/** The curtain falls between these. */
const FALLS = 2.12;
const OPENS = 2.62;
/** A question goes up this long after the rest before it, and the next bit follows it. */
const ASKED = 0.06;
const COMES = 0.26;

export function hallAt(beat: number) {
  const lecture = 0.03 * ramp(beat, 0.3, 1) + (BITS[0].second / LECTURE.seconds - 0.03) * ramp(beat, 1.02, 1.9);
  const curtain = ramp(beat, FALLS, OPENS);
  // Every question pulls up the bit that answers it.
  const reel = [3, 4, 5].reduce((sum, rest) => sum + ramp(beat, READY[rest] + COMES, READY[rest] + COMES + 0.34), 0);
  const bit = Math.round(reel);
  return {
    /** Share of the lecture that has run in the first showing, and whether it has begun at all. */
    lecture, begun: beat > 0.36,
    curtain,
    /** The bar of the first showing goes up and comes apart into parts. */
    cut: ramp(beat, FALLS + 0.16, OPENS + 0.1),
    rise: ramp(beat, OPENS - 0.08, OPENS + 0.34),
    reel, bit,
    /** The parts in between are seen as well by the end. */
    whole: ramp(beat, 5.85, 6.2),
    /** Those with a lower rank have left, and those with a lower one have come back. */
    gone: (beat - 0.5) / 1.42,
    back: (beat - OPENS - 0.06) / 0.4,
    line: [0.5, 1.5, FALLS + 0.2, 3.45, 5.85].filter((from) => beat >= from).length,
    /** One for each question: 0 not asked yet, 1 asked, 2 answered. */
    asked: BITS.map((_, index) => {
      const rest = READY[index + 3];
      return ramp(beat, rest - 0.24, rest - 0.04) + (index === BITS.length - 1 ? 0 : ramp(beat, rest + ASKED, rest + COMES + 0.06));
    }),
  };
}
export type Hall = ReturnType<typeof hallAt>;

export function clockAt(share: number): string {
  const seconds = Math.round(share * LECTURE.seconds);
  return `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
