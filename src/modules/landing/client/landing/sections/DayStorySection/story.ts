/**
 * One day, told on one scroll. Everything on screen is a function of `p` (0 to 1), so the wall that slides past,
 * the clip that slides in and the part that lights up can never disagree.
 */

export type MomentId = 'bus' | 'ten' | 'curious' | 'tired';

export interface Clip {
  title: string;
  image: string;
  /** Number of this part in the full course, from 1. */
  part: number;
  minutes: number;
  fit: string;
  captions: string[];
}

export interface Scene {
  id: 'desk' | MomentId;
  time: string;
  lead: string;
  accent: string;
  clip: Clip;
}

const art = (name: string) => `/images/landing/day/${name}.webp`;

export const COURSE = { title: 'The Night Sky', length: '2h 14m', stoppedAt: '04:02' };

/** Minutes of each part. They add up to the 2h 14m video. */
export const PARTS = [7, 6, 5, 8, 6, 7, 6, 8, 5, 7, 6, 8, 7, 6, 8, 7, 7, 6, 8, 6];
export const COURSE_MINUTES = PARTS.reduce((sum, minutes) => sum + minutes, 0);
const WATCHED_BEFORE = 4;

export const SCENES: Scene[] = [
  {
    id: 'desk',
    time: 'Monday, 9:40 pm',
    lead: 'Courses expect',
    accent: 'two free hours.',
    clip: { title: 'What is light, really?', image: art('clip-light'), part: 1, minutes: 7, fit: '41% Channel / 38% Overall', captions: [] },
  },
  {
    id: 'bus',
    time: 'Tuesday, 8:12 am',
    lead: 'On a bus.',
    accent: 'Just listen.',
    clip: {
      title: 'The woman who measured the sky',
      image: art('clip-leavitt'),
      part: 12,
      minutes: 8,
      fit: '96% Channel / 91% Overall',
      captions: ['Henrietta Leavitt compared photographs of stars.', 'The brighter ones, she noticed, blinked more slowly.', 'It gave us a ruler for the universe.'],
    },
  },
  {
    id: 'ten',
    time: '1:05 pm',
    lead: 'Ten minutes.',
    accent: 'One that fits.',
    clip: {
      title: 'How far away is a star?',
      image: art('clip-distance'),
      part: 5,
      minutes: 6,
      fit: '94% Channel / 89% Overall',
      captions: ['Hold up a thumb. Close one eye, then the other.', 'Your thumb jumps. Nearby stars do it too,', 'as the Earth swings around the Sun.'],
    },
  },
  {
    id: 'curious',
    time: '6:30 pm',
    lead: 'Curious.',
    accent: 'Go exploring.',
    clip: {
      title: 'Standing beside a black hole',
      image: art('clip-blackhole'),
      part: 17,
      minutes: 7,
      fit: '97% Channel / 84% Overall',
      captions: ['Light from behind it bends over the top,', 'so you would see the far side too,', 'wrapped around the dark like a halo.'],
    },
  },
  {
    id: 'tired',
    time: '10:15 pm',
    lead: 'Tired.',
    accent: 'Something lighter.',
    clip: {
      title: 'Why is the night dark?',
      image: art('clip-dark'),
      part: 3,
      minutes: 5,
      fit: '95% Channel / 90% Overall',
      captions: ['If the stars went on forever, night would be bright.', 'It isn’t. The universe had a beginning,', 'and some light has not reached us yet.'],
    },
  },
];

/** Waits just past the edge at the end of the day, so the feed never looks finished. */
export const NEXT_CLIP = { image: art('clip-gold') };

const clamp = (value: number) => Math.min(1, Math.max(0, value));
/** 0 before `from`, 1 after `to`, eased in between. */
export function ramp(p: number, from: number, to: number): number {
  const x = clamp((p - from) / (to - from));
  return x * x * x * (x * (6 * x - 15) + 10);
}

/** When each wall slides past. Between two of these the day stands still. */
const TRAVELS: [number, number][] = [
  [0.25, 0.36],
  [0.44, 0.54],
  [0.62, 0.72],
  [0.79, 0.88],
];

/** The place on the scroll where each scene has settled. The last one is the end of the story. */
export const RESTS = [0, 0.4, 0.58, 0.755, 0.905];
export const TURN = 0.225;
export const END = 1;

export interface Frame {
  /** Where the day is: 0 is the desk, 4 is the sofa. The feed is at the same place. */
  day: number;
  /** The long video becoming parts in the player. */
  made: number;
  /** The parts coming back as one long video. */
  ended: number;
}

export function frameAt(p: number): Frame {
  return {
    day: TRAVELS.reduce((sum, [from, to]) => sum + ramp(p, from, to), 0),
    made: ramp(p, 0.045, 0.2),
    ended: ramp(p, 0.925, 0.98),
  };
}

/** Which scenes have played by now, desk excluded. */
export function playedScenes(day: number): Scene[] {
  return SCENES.slice(1, Math.floor(day + 0.35) + 1);
}

export function percentWatched(day: number): number {
  const minutes = playedScenes(day).reduce((sum, scene) => sum + scene.clip.minutes, WATCHED_BEFORE);
  return Math.round((minutes / COURSE_MINUTES) * 100);
}

export const MINUTES_TODAY = SCENES.slice(1).reduce((sum, scene) => sum + scene.clip.minutes, 0);

/** Left edge and width of every part, as fractions of the whole video. */
export const PART_SPANS = PARTS.map((minutes, index) => ({
  start: PARTS.slice(0, index).reduce((sum, m) => sum + m, 0) / COURSE_MINUTES,
  size: minutes / COURSE_MINUTES,
}));

/** A hand-drawn cloud around a 920 by 660 box: round puffs of uneven width, walked clockwise. */
export function cloudPath(): string {
  const top = [150, 178, 196, 162, 134];
  const right = [148, 172, 150];
  const [left, upper, width, height] = [50, 46, 820, 568];
  const points: [number, number][] = [];
  let x = left;
  let y = upper;
  points.push([x, y + 40]);
  for (const step of top) points.push([(x += step), y]);
  x = left + width;
  points[points.length - 1] = [x - 6, y + 34];
  for (const step of right) points.push([x, (y += step)]);
  y = upper + height;
  points[points.length - 1] = [x - 8, y - 30];
  for (const step of [148, 170, 186, 172]) points.push([(x -= step), y]);
  points.push([left + 6, y - 34]);
  for (const step of [158, 176]) points.push([left, (y -= step)]);
  const all = [...points, points[0]];
  return (
    all
      .map(([px, py], index) => {
        if (index === 0) return `M${px} ${py}`;
        const [qx, qy] = all[index - 1];
        const r = Math.round(Math.hypot(px - qx, py - qy) * 0.56);
        return `A${r} ${r} 0 0 1 ${px} ${py}`;
      })
      .join('') + 'Z'
  );
}
