/**
 * One day, told on one scroll. Everything on screen is a function of `p` (0 to 1), so the wall that slides past,
 * the clip that slides in and the part that lights up can never disagree.
 */

export type MomentId = 'bus' | 'ten' | 'curious' | 'tired';
export type ChannelId = 'default' | 'spark' | 'explore' | 'build' | 'listen' | 'deep_dive' | 'quick';

/** The channel menu of the real player (`ChannelSelector`): same names, same order. Default is the button itself, the others fan out from it. */
export const CHANNELS: { id: ChannelId; label: string; means: string }[] = [
  { id: 'default', label: 'Default', means: 'just play' },
  { id: 'spark', label: 'Spark', means: 'something fun' },
  { id: 'explore', label: 'Explore', means: 'something new' },
  { id: 'build', label: 'Build', means: 'something to make' },
  { id: 'listen', label: 'Listen', means: 'read it to me' },
  { id: 'deep_dive', label: 'Deep Dive', means: 'the full story' },
  { id: 'quick', label: 'Quick', means: 'something short' },
];
export const FAN = CHANNELS.slice(1);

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
  /** What is going on around her. Never what happens next: that is for her tap to bring. */
  lead: string;
  accent: string;
  /** What she wishes for, in the words that stand beside the channel she then taps. */
  wish: string;
  /** What Undone does about it. Shown once it has. */
  gets: string;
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
    wish: '',
    gets: 'Books, videos, PDFs, articles, websites.',
    channel: 'default',
    clip: { kind: 'video', title: 'What is light, really?', image: art('clip-light'), part: 1, minutes: 7, captions: [] },
  },
  {
    id: 'bus',
    time: '8:12 am',
    spot: 'on the bus',
    lead: 'On the bus,',
    accent: 'she’d rather look outside.',
    wish: 'Read it to me.',
    gets: 'Undone reads her book out loud.',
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
    wish: 'Something short.',
    gets: 'Undone picks a video that fits.',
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
    wish: 'Something new.',
    gets: 'Undone digs up a video she forgot.',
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
    accent: 'she’s done being serious.',
    wish: 'Something fun.',
    gets: 'Undone picks a short, odd article.',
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
 * The timeline, in beats of about two thirds of a screen of scrolling. Every moment runs the same way, and nothing happens
 * without a cause you have just seen: the place changes, she wishes for something, she taps the round button, the menu
 * fans out from it, she taps the channel that says what she wished for, and the piece opens out of that channel.
 */
export const BEATS = 13.2;
export const SCENE_COUNT = SCENES.length - 1;
const MENU = 2.2;
const LENGTH = 2.3;
const startOf = (scene: number) => 3.3 + (scene - 1) * LENGTH;
const at = (beat: number) => beat / BEATS;

/** Where the pieces lie ready, where the menu is open for the first time, and the end. */
export const TURN = at(2.08);
export const PICK = at(3.25);
export const END = 1;
/** Where each scene has its piece on, and where she stands wishing for it. */
export const RESTS = [0, 1, 2, 3, 4].map((scene) => (scene === 0 ? 0 : at(startOf(scene) + 2.22)));
export const WISHES = [1, 2, 3, 4].map((scene) => at(startOf(scene) + 0.98));
/**
 * Where the page rests on a computer: each scene has settled and the next change is a hair away, so a push shows at once.
 * The pile, the long strip, the pieces, the open menu, then a wish and its answer four times, and the end.
 */
export const READY = [at(0.18), at(0.96), TURN, PICK, ...WISHES.flatMap((wish, index) => [wish, RESTS[index + 1]]), END];

/** The round button in the corner of the player, and how far from it the channels stand, in the stage’s own pixels. */
export const HUB = [28, 36];
export const REACH = 340;
/** Where a channel stands, seen from the button: a quarter of a circle, from straight right to straight down. */
export function spotOf(channel: ChannelId): [x: number, y: number, angle: number] {
  const n = FAN.findIndex(({ id }) => id === channel);
  if (n < 0) return [0, 0, 0];
  const angle = (n * 90) / (FAN.length - 1);
  return [Math.cos((angle * Math.PI) / 180) * REACH, Math.sin((angle * Math.PI) / 180) * REACH, angle];
}

/** Her fingertip seen from the button, how the hand is turned, and whether it is there at all. */
type Pose = [beat: number, x: number, y: number, tilt: number, there: number];
function poseAt(poses: Pose[], beat: number): number[] {
  const next = poses.findIndex(([when]) => when > beat);
  if (next === 0) return poses[0].slice(1);
  if (next < 0) return poses[poses.length - 1].slice(1);
  const [from, to] = [poses[next - 1], poses[next]];
  const x = ramp(beat, from[0], to[0]);
  return from.slice(1).map((value, key) => value + (to[key + 1] - value) * x);
}
/** Down just before `when`, up again just after. */
const press = (beat: number, when: number) => ramp(beat, when - 0.06, when) - ramp(beat, when + 0.02, when + 0.1);

/** When she taps the button, and when the channel, counted from the start of a moment. */
const OPENS = 1.12;
const TAPS = 1.68;
/** What she had on stays faintly there behind the menu, until she has chosen something else. */
const DIM = 0.87;

export interface Frame {
  /** Where the day is: 0 is the desk, 4 is the sofa. */
  day: number;
  /** Which scene's clip is on. It changes behind the veil. */
  feed: number;
  /** The scene she is choosing for, or has chosen for. */
  moment: number;
  /** Darkness over the player while she makes up her mind. */
  veil: number;
  /** The menu, from the button to all the way out. */
  fan: number;
  wish: number;
  /** The hole in the veil through which the piece comes, growing from the channel she tapped. */
  hole: number;
  /** Her finger has reached the channel; she has tapped it. */
  lit: boolean;
  tapped: boolean;
  hand: { x: number; y: number; tilt: number; there: number; press: number };
  /** The ring that spreads from a tap, 0 to 1. */
  ring: number;
  /** The paused video swelling into one long strip. */
  stretch: number;
  /** The strip becoming parts in the player. */
  made: number;
  /** The parts coming back as one long video. */
  ended: number;
}

export function frameAt(p: number): Frame {
  const beat = p * BEATS;
  const day = [1, 2, 3, 4].reduce((total, scene) => total + ramp(beat, startOf(scene), startOf(scene) + 0.7), 0);
  const long = { stretch: ramp(beat, 0.1, 0.75), made: ramp(beat, 0.85, 1.9), ended: ramp(beat, 12.55, 13) };

  // At the desk she opens the menu once, only to show what is in it.
  if (beat < startOf(1)) {
    const tap = MENU + 0.4;
    const [x, y, tilt, there] = poseAt([[MENU - 0.08, 120, 330, -20, 0], [MENU + 0.06, 90, 210, -22, 1], [tap - 0.08, 10, 12, -28, 1], [tap + 0.12, 10, 12, -28, 1], [tap + 0.5, 360, 300, -16, 1]], beat);
    return {
      ...long, day, feed: 0, moment: 0, veil: ramp(beat, MENU - 0.1, MENU + 0.2) * DIM, fan: ramp(beat, tap, tap + 0.34), wish: ramp(beat, tap + 0.1, tap + 0.45), hole: 0, lit: false, tapped: false,
      hand: { x, y, tilt, there, press: press(beat, tap) }, ring: clamp((beat - tap) / 0.26),
    };
  }

  const moment = Math.min(SCENE_COUNT, 1 + Math.floor((beat - startOf(1)) / LENGTH));
  const t = beat - startOf(moment);
  const [cx, cy, angle] = spotOf(SCENES[moment].channel);
  // The hand comes at a channel from the side where it does not cover the channel’s name.
  const lean = -10 - (angle / 90) * 46;
  const touch: Pose[] = [[0.62, 170, 420, -20, 0], [0.74, 130, 260, -22, 1], [0.95, 62, 84, -26, 1], [OPENS - 0.07, 10, 12, -28, 1], [OPENS + 0.1, 10, 12, -28, 1], [TAPS - 0.08, cx + 12, cy + 14, lean, 1], [TAPS + 0.1, cx + 12, cy + 14, lean, 1], [TAPS + 0.36, cx + 90, cy + 250, lean, 0]];
  const first = moment === 1;
  const left = first && t < 0.5;
  const [x, y, tilt, there] = poseAt(left ? [[0, 360, 300, -16, 1], [0.3, 420, 520, -16, 0]] : touch, t);
  const since = t < TAPS ? OPENS : TAPS;
  return {
    ...long,
    day,
    feed: moment - 1 + ramp(t, TAPS + 0.04, TAPS + 0.08),
    moment,
    // She closes the menu again before she leaves the desk.
    veil: ((first ? 1 - ramp(t, 0.04, 0.26) : 0) + ramp(t, 0.36, 0.62)) * (DIM + (1 - DIM) * ramp(t, TAPS - 0.3, TAPS - 0.05)),
    fan: (first ? 1 - ramp(t, 0, 0.24) : 0) + ramp(t, OPENS, OPENS + 0.28),
    wish: ramp(t, 0.6, 0.86),
    hole: ramp(t, TAPS + 0.08, TAPS + 0.52),
    lit: t >= TAPS - 0.1,
    tapped: t >= TAPS,
    hand: { x, y, tilt, there, press: press(t, OPENS) + press(t, TAPS) },
    ring: t < OPENS ? 0 : clamp((t - since) / 0.26),
  };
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
