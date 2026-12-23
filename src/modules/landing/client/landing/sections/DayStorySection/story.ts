/**
 * One day, told on one scroll. Everything on screen is a function of `p` (0 to 1), so the wall that slides past,
 * the clip that slides in and the part that lights up can never disagree.
 */

export type MomentId = 'bus' | 'ten' | 'curious' | 'tired';
export type ChannelId = 'default' | 'spark' | 'explore' | 'listen' | 'quick';

/** The channels she uses, clockwise from the top with Default in the middle. The real dial also has Build and Deep Dive; a visitor never sees those used, so they are left out. */
export const CHANNELS: { id: ChannelId; label: string; means: string }[] = [
  { id: 'default', label: 'Default', means: 'just play' },
  { id: 'spark', label: 'Spark', means: 'something fun' },
  { id: 'explore', label: 'Explore', means: 'something new' },
  { id: 'listen', label: 'Listen', means: 'read it to me' },
  { id: 'quick', label: 'Quick', means: 'something quick' },
];

/** What a piece was cut from. Written pieces show as a page, as they do in the real player. */
export type Kind = 'video' | 'book' | 'article';

export interface Clip {
  kind: Kind;
  title: string;
  image: string;
  /** Number of this part in the full course, from 1. */
  part: number;
  minutes: number;
  /** Subtitles of a video, or the paragraphs of a page. */
  captions: string[];
}

export interface Scene {
  id: 'desk' | MomentId;
  time: string;
  /** The moment in a word or two, for the opening picture. */
  spot: string;
  /** What is going on around her, then what she does about it. */
  lead: string;
  accent: string;
  /** What she taps, and what Undone does about it. */
  why: string;
  channel: ChannelId;
  clip: Clip;
}

const art = (name: string) => `/images/landing/day/${name}.webp`;

export const COURSE = { title: 'Space' };

/** Minutes of each piece of the course: a book, a few videos and some articles about space. */
export const PARTS = [7, 6, 5, 8, 6, 7, 6, 8, 5, 7, 6, 8, 7, 6, 8, 7, 7, 6, 8, 6];
export const COURSE_MINUTES = PARTS.reduce((sum, minutes) => sum + minutes, 0);
const WATCHED_BEFORE = 4;

export const SCENES: Scene[] = [
  {
    id: 'desk',
    time: 'What is Undone?',
    spot: '',
    lead: 'Finish anything long,',
    accent: 'a little at a time.',
    why: 'Books, videos, PDFs, articles, websites.',
    channel: 'default',
    clip: { kind: 'video', title: 'What is light, really?', image: art('clip-light'), part: 1, minutes: 7, captions: [] },
  },
  {
    id: 'bus',
    time: '8:12 am',
    spot: 'on the bus',
    lead: 'On the bus,',
    accent: 'her book reads itself.',
    why: 'She taps Listen. Undone reads the page out loud.',
    channel: 'listen',
    clip: {
      kind: 'book',
      title: 'The woman who measured the sky',
      image: art('page-book'),
      part: 12,
      minutes: 8,
      captions: ['Henrietta Leavitt was paid thirty cents an hour to look at photographs of stars.', 'Some of them blinked. The brighter ones, she noticed, blinked more slowly.', 'With that, anyone could work out how far away a star is.'],
    },
  },
  {
    id: 'ten',
    time: '1:05 pm',
    spot: 'in a queue',
    lead: 'In the coffee queue,',
    accent: 'she has six minutes.',
    why: 'She taps Quick. Undone picks a video that fits.',
    channel: 'quick',
    clip: {
      kind: 'video',
      title: 'How far away is a star?',
      image: art('clip-distance'),
      part: 5,
      minutes: 6,
      captions: ['Hold up a thumb. Close one eye, then the other.', 'Your thumb jumps. Nearby stars do it too,', 'as the Earth swings around the Sun.'],
    },
  },
  {
    id: 'curious',
    time: '6:30 pm',
    spot: 'walking home',
    lead: 'Walking home,',
    accent: 'she starts to wonder.',
    why: 'She taps Explore. Undone digs up a video she forgot.',
    channel: 'explore',
    clip: {
      kind: 'video',
      title: 'Standing beside a black hole',
      image: art('clip-blackhole'),
      part: 17,
      minutes: 7,
      captions: ['Light from behind it bends over the top,', 'so you would see the far side too,', 'wrapped around the dark like a halo.'],
    },
  },
  {
    id: 'tired',
    time: '10:15 pm',
    spot: 'on the sofa',
    lead: 'On the sofa,',
    accent: 'she wants something fun.',
    why: 'She taps Spark. Undone picks a short, odd article.',
    channel: 'spark',
    clip: {
      kind: 'article',
      title: 'Why is the night dark?',
      image: art('page-article'),
      part: 3,
      minutes: 5,
      captions: ['If the stars went on forever, every patch of sky would end in one. Night would be bright.', 'It isn’t. So the stars can’t go on forever.', 'The universe had a beginning, and some of its light is still on the way.'],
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

/**
 * The timeline, in beats of about two thirds of a screen of scrolling. Every moment runs the same way, and in this
 * order, so cause comes before effect: the place changes, she turns the dial, the feed follows.
 */
const BEATS = 10;
export const SCENE_COUNT = SCENES.length - 1;
const startOf = (scene: number) => 2.8 + (scene - 1) * 1.6;
const at = (beat: number) => beat / BEATS;

/** The place on the scroll where each scene has settled, and the three pauses at the desk and the end. */
export const RESTS = [0, 1, 2, 3, 4].map((scene) => (scene === 0 ? 0 : at(startOf(scene) + 1.5)));
export const TURN = at(2.05);
export const PICK = at(2.62);
export const END = 1;
/**
 * Where the page rests on a computer: each scene has settled and the next change is a hair away, so a push shows at once.
 * The pile, the long strip, the pieces, the dial, the four moments and the end.
 */
export const READY = [0.18, 0.96, 2.23, startOf(1) + 0.05, startOf(2) + 0.05, startOf(3) + 0.05, startOf(4) + 0.05, 9.33, 10].map(at);

export interface Frame {
  /** Where the day is: 0 is the desk, 4 is the sofa. */
  day: number;
  /** Which scene's channel the dial points at. */
  turned: number;
  /** Which scene's clip is on. */
  feed: number;
  /** The channel dial, closed to open. */
  dial: number;
  /** The paused video swelling into one long strip. */
  stretch: number;
  /** The strip becoming parts in the player. */
  made: number;
  /** The parts coming back as one long video. */
  ended: number;
}

export function frameAt(p: number): Frame {
  const beat = p * BEATS;
  const each = [1, 2, 3, 4].map(startOf);
  const sum = (from: number, to: number) => each.reduce((total, start) => total + ramp(beat, start + from, start + to), 0);
  // The dial opens once at the desk, to introduce itself, and is still open when the bus arrives.
  const opened = ramp(beat, 2.2, 2.45) + each.slice(1).reduce((total, start) => total + ramp(beat, start + 0.6, start + 0.76), 0);
  return {
    day: sum(0, 0.7),
    turned: sum(0.78, 1),
    feed: sum(1.06, 1.42),
    dial: opened - sum(1.04, 1.18),
    stretch: ramp(beat, 0.1, 0.75),
    made: ramp(beat, 0.85, 1.9),
    ended: ramp(beat, 9.3, 9.8),
  };
}

/** Where the dial points: an angle in degrees, clockwise from the right, and how far out from the middle. */
export function aimAt(turned: number): { angle: number; reach: number; channel: ChannelId } {
  // Listen, Quick, Explore, Spark: always by way of the top.
  const stops = [90, 90, 180, 360, 270];
  const from = Math.min(SCENE_COUNT - 1, Math.floor(turned));
  const angle = stops[from] + (stops[from + 1] - stops[from]) * (turned - from);
  const reach = Math.min(1, turned);
  const nearest = 1 + (Math.round((angle + 90) / 90) % 4);
  return { angle, reach, channel: CHANNELS[reach < 0.5 ? 0 : nearest].id };
}

/** Which scenes have played by now, desk excluded. */
export function playedScenes(feed: number): Scene[] {
  return SCENES.slice(1, Math.floor(feed + 0.35) + 1);
}

export function percentWatched(feed: number): number {
  const minutes = playedScenes(feed).reduce((sum, scene) => sum + scene.clip.minutes, WATCHED_BEFORE);
  return Math.round((minutes / COURSE_MINUTES) * 100);
}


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
