import { ramp } from '../ramp';
import type { Moment } from './pieces';

/**
 * Ten free minutes. Nine go on looking for something, one flick at a time. Then the same ten again, and she only presses play.
 * Her phone is the one spot that never moves: everything opens out of it and goes back into it, and the room changes around it.
 * Everything on screen follows one number, the beat, so the words and the pictures cannot disagree.
 */
export const LINES = [
  ['Ten minutes,', 'all to yourself.'],
  ['And nine of them', 'go on choosing.'],
  ['Here, you just', 'press play.'],
  ['Rotten day? Here’s', 'something far, far away.'],
  ['Hands full', 'of dishes?'],
  ['Here’s one', 'you just listen to.'],
  ['Wide awake', 'at two?'],
  ['Here’s something', 'to wonder about.'],
  ['A slow', 'Sunday?'],
  ['Here’s the big one', 'you kept putting off.'],
  ['Ten minutes free.', 'Not one spent choosing.'],
];
const LINE_UNTIL = [0.2, 1.08, 1.66, 2.14, 2.66, 3.14, 3.66, 4.14, 4.66, 5.14];

/** What she flicks past. Each one costs a minute. */
export const FLICKED = [
  { image: 'hero/bridge', title: 'How bridges stand up', size: '1 h 12 min', says: 'Too long.' },
  { image: 'hero/market', title: 'Economics for beginners', size: '3 h 40 min', says: 'Not after today.' },
  { image: 'hero/piano', title: 'Music theory, from zero', size: '24 videos', says: 'Maybe later.' },
  { image: 'friend/oven', title: 'The whole history of pizza', size: '3 h', says: 'Seen it.' },
  { image: 'hero/coffee', title: 'A history of coffee', size: '50 min', says: 'Hmm.' },
  { image: 'day/clip-light', title: 'Light, explained', size: '2 h 5 min', says: 'No.' },
  { image: 'friend/dough', title: 'Bread at home', size: '18 videos', says: 'No.' },
  { image: 'day/clip-gold', title: 'Where gold comes from', size: '45 min', says: 'No.' },
  { image: 'day/clip-dark', title: 'Why the night is dark', size: '1 h 30 min', says: 'No.' },
  { image: 'day/clip-distance', title: 'How far is a star?', size: '2 h', says: 'Oh. Time’s up.' },
];
export const MINUTES = FLICKED.length;
/** She is patient at first. */
const FLICKS = [0.36, 0.48, 0.58, 0.66, 0.71, 0.75, 0.79, 0.83, 0.88];

/** The moments, in the order they are told. */
export const SCENES: { id: Moment['id']; from: string; on: number; watched: number }[] = [
  { id: 'rotten', from: 'YouTube', on: 2, watched: 31 },
  { id: 'dishes', from: 'Book', on: 4, watched: 52 },
  { id: 'sleep', from: 'YouTube', on: 3, watched: 44 },
  { id: 'sunday', from: 'YouTube', on: 6, watched: 78 },
];
/** The page that is read to her, the way the reader shows it. */
export const PAGE = {
  title: 'What Saturn’s rings are made of',
  text: ['Mostly water ice. Some pieces are as small as a grain of sand, and a few are as large as a house.', 'From far away they look solid. Up close there are countless pieces, each on its own way around.', 'They are wider than twenty Earths side by side, and thinner than most streets are long.'],
};

/** Where it comes to rest, and how long it takes to get to each, in milliseconds. A room has to be seen before it is answered. */
export const READY = [0.05, 1, 2, 3, 4, 5, 5.4];
export const TIMES = [950, 5600, 4400, 4000, 4000, 4000, 2200];
export const FAST = [undefined, 1.6, 1.6, 1.6, 1.6, 1.6, undefined];

/** Everything on screen at one beat. Glides run from 0 to 1, but for the reel, which counts flicks. */
export function choosingAt(beat: number) {
  const scene = Math.min(SCENES.length - 1, Math.max(0, Math.floor(beat - 1.4)));
  const start = scene + 1;
  const reel = FLICKS.reduce((total, at) => total + ramp(beat, at, at + 0.045), 0);
  const back = ramp(beat, 1.12, 1.4);
  const card = Math.round(reel);
  const choose = ramp(beat, 0.2, 0.33) - ramp(beat, 1.04, 1.2);
  return {
    line: LINE_UNTIL.filter((until) => beat > until).length,
    scene,
    card,
    /** She says it once the card has stopped. */
    says: choose === 1 && Math.abs(reel - card) < 0.05 && (card > 0 || beat > 0.33),
    left: Math.round(MINUTES - reel * (1 - back)),
    reel,
    choose,
    /** The rooms lie on top of each other, each fading in over the last one once the player is back in the phone. */
    rooms: SCENES.map((_, index) => (index ? ramp(beat, index + 1.13, index + 1.28) : 1)),
    button: ramp(beat, start + 0.34, start + 0.44) - ramp(beat, start + 0.66, start + 0.7),
    press: ramp(beat, start + 0.54, start + 0.59) - ramp(beat, start + 0.6, start + 0.65),
    open: ramp(beat, start + 0.62, start + 0.86) - ramp(beat, start + 1.03, start + 1.17),
    minutes: 1 - ramp(beat, 1.5, 1.6) + ramp(beat, 5.2, 5.34),
  };
}
