import { ramp } from '../ramp';

/**
 * How you got to know your best friend, and how you could get to know anything: in bits, out of order, with nobody keeping track.
 * The friend's half and the video's half are the same story, so they move the same way: a picture, then a photo of it at the side.
 * Everything on screen follows one number, the beat, so the words and the pictures cannot disagree.
 */
export const LINES = [
  ['You know your best friend’s', 'whole life.'],
  ['They never told it', 'in order.'],
  ['Nobody kept track.', 'It never felt like work.'],
  ['What if they’d', 'started at birth?'],
  ['You’d never have', 'made it through.'],
  ['That’s how long videos', 'talk to you.'],
  ['Undone tells it', 'like a friend.'],
  ['A bit here, a bit there.', 'Undone keeps track.'],
  ['And before you know it,', 'you’ve finished it.'],
];
const LINE_UNTIL = [0.12, 1.12, 2.15, 3.08, 4.12, 5.15, 6.12, 7.64];

/** The times you heard some of it. `focus` is where to look in the picture when there is only room for part of it. */
export const TIMES_TOGETHER = [
  { image: 'noodles', focus: 65 }, { image: 'rain', focus: 30 }, { image: 'kitchen', focus: 60 }, { image: 'bus', focus: 50 },
];
/** The parts of the video, in the order they come up: the best one first, the way a friend would. */
export const BITS = [
  { image: 'slice', title: 'The first bite', minutes: 4 },
  { image: 'dough', title: 'Throwing the dough', minutes: 6 },
  { image: 'oven', title: 'Into the fire', minutes: 5 },
  { image: 'sauce', title: 'The sauce', minutes: 3 },
];
export const VIDEO_MINUTES = 180;
/** Which piece of the three hours gets filled in when, from the first piece to the last. */
export const FILLED = [3, 8, 1, 6, 10, 4, 9, 0, 11, 5, 2, 7];

/** Who says what, and when. `x` is where they stand in the picture, in percent; `handX` is the same on an upright screen. */
export const TALK = [
  { from: -1, to: 0.1, text: 'So I’m fifteen, right…', x: 74, handX: 78 },
  { from: 0.24, to: 0.42, text: 'Wait, I’m seven here.', x: 54, handX: 67 },
  { from: 0.56, to: 0.74, text: 'I never told you this…', x: 73, handX: 80 },
  { from: 0.88, to: 1.1, text: 'Okay, so last Tuesday…', x: 66, handX: 75 },
  { from: 2.55, to: 2.78, text: 'I was born on a Tuesday.', x: 80, handX: 71 },
  { from: 2.82, to: 3.06, text: 'Remember where we stopped!', x: 80, handX: 71 },
  { from: 3.24, to: 3.5, text: 'And that was week one.', x: 80, handX: 71 },
  { from: 3.6, to: 4.08, text: 'So then I turned one…', x: 80, handX: 86 },
  { from: 4.5, to: 5.1, text: 'Before pizza, there was wheat.', x: 78, handX: 66 },
  { from: 7.9, to: 9, text: 'That was three hours?', x: 74, handX: 83 },
];

/** Where it comes to rest, and how long it takes to get to each, in milliseconds. */
export const READY = [0.05, 1, 2, 3, 4, 5, 6, 7, 8];
export const TIMES = [900, 5600, 2400, 4200, 3400, 2800, 2800, 5600, 4600];

/** When the picture moves on, in both halves alike. */
const turns = (beat: number, start: number) => [0.1, 0.42, 0.74].map((at) => ramp(beat, start + at, start + at + 0.14));
const sum = (parts: number[]) => parts.reduce((total, part) => total + part, 0);

/** Everything on screen at one beat. Each value runs from 0 to 1, but for the reel, which counts bits. */
export function friendAt(beat: number) {
  const together = turns(beat, 0);
  const bits = turns(beat, 6);
  const bitReel = sum(bits);
  return {
    line: LINE_UNTIL.filter((until) => beat > until).length,
    talk: TALK.findIndex(({ from, to }) => beat >= from && beat < to),
    /** Each picture lifts off the next one and becomes a photo at the side. */
    photos: [...together, ramp(beat, 1.1, 1.4)],
    /** All four of them, side by side, then gone. */
    gather: ramp(beat, 1.15, 1.6),
    gone: ramp(beat, 2.08, 2.32),
    /** The frame itself is away while the photos are in the middle. */
    frame: 1 - ramp(beat, 1.08, 1.12) + ramp(beat, 2.24, 2.44),
    birth: ramp(beat, 1.5, 1.6),
    /** The same evening, much later: they are still talking and you are fast asleep. */
    asleep: ramp(beat, 3.2, 3.42),
    /** An upright screen has no room for both, so it looks from one to the other. */
    look: ramp(beat, 3.5, 3.72),
    wheat: ramp(beat, 4.1, 4.32),
    /** The three hours: cut up for the feed, filled in bit by bit in no order, and whole again once it is all seen. */
    bar: ramp(beat, 4.34, 4.5) - ramp(beat, 5.2, 5.4) + ramp(beat, 7.04, 7.16),
    cut: ramp(beat, 5.1, 5.3) - ramp(beat, 7.6, 7.76),
    fill: ramp(beat, 7.16, 7.58),
    /** The video draws in and becomes the feed. */
    open: ramp(beat, 5.3, 5.65),
    bitReel,
    bit: Math.round(bitReel),
    bits: [...bits, ramp(beat, 7.64, 7.9)],
    finished: ramp(beat, 7.66, 7.92),
    /** On an upright screen the frame sits lower until there are photos under it. */
    low: 1 - ramp(beat, 0.1, 0.24) + ramp(beat, 2.1, 2.3) - ramp(beat, 6.1, 6.24),
  };
}
