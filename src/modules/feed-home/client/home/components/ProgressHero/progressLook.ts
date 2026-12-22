import type { HomeProgress } from '../../models';

export type BoardId = 'dots' | 'stars' | 'windows' | 'books' | 'flowers';
export type Weather = 'snow' | 'petals' | 'sun' | 'leaves' | 'confetti' | 'fireworks';
export type SceneId = 'balloon' | 'train' | 'lighthouse' | 'fox' | 'rocket' | 'guitar' | 'telescope' | 'robot' | 'podium';

export interface Scene {
  art: string;
  size: [width: number, height: number];
  /** Drawn height on a computer, in pixels. */
  height: number;
  sky: string;
  ground: string;
  onGround: string;
  night?: boolean;
  /** Small things that rise from the art: smoke, notes, snores. */
  rising?: { signs: string[]; from: [x: number, y: number] };
}

const [NAVY, BLUE, YELLOW, RED, GREEN] = ['#08143d', '#1f2a8f', '#ffd477', '#b93822', '#2a5a41'];
const SMOKE = ['', '', ''];

export const SCENES: Record<SceneId, Scene> = {
  balloon: { art: 'o-balloon', size: [218, 341], height: 122, sky: YELLOW, ground: BLUE, onGround: '#fff' },
  train: { art: 't-loco', size: [452, 194], height: 58, sky: '#cbe3f1', ground: GREEN, onGround: '#fff', rising: { signs: SMOKE, from: [77, 4] } },
  lighthouse: { art: 'l-lighthouse', size: [267, 409], height: 138, sky: BLUE, ground: NAVY, onGround: '#fff', night: true },
  fox: { art: 'o-fox', size: [270, 233], height: 76, sky: '#fbcba8', ground: GREEN, onGround: '#fff', rising: { signs: ['z', 'z', 'z'], from: [62, 10] } },
  rocket: { art: 'l-rocket', size: [249, 410], height: 134, sky: NAVY, ground: RED, onGround: '#fff', night: true, rising: { signs: SMOKE, from: [50, 88] } },
  guitar: { art: 'l-guitar', size: [265, 396], height: 128, sky: '#cfe3c8', ground: RED, onGround: '#fff', rising: { signs: ['♪', '♫', '♪'], from: [58, 30] } },
  telescope: { art: 'o-telescope', size: [264, 297], height: 108, sky: '#12393f', ground: YELLOW, onGround: NAVY, night: true },
  robot: { art: 'l-robot', size: [262, 440], height: 128, sky: '#f6b09c', ground: NAVY, onGround: '#fff' },
  podium: { art: 'l-podium', size: [455, 420], height: 116, sky: YELLOW, ground: GREEN, onGround: '#fff' },
};

/** Scenes join the rotation as more gets finished, so the page keeps growing with the learner. */
const ROTATION: Array<{ id: SceneId; from: number }> = [
  { id: 'balloon', from: 0 },
  { id: 'lighthouse', from: 0 },
  { id: 'train', from: 0 },
  { id: 'rocket', from: 10 },
  { id: 'fox', from: 0 },
  { id: 'telescope', from: 25 },
  { id: 'guitar', from: 10 },
  { id: 'robot', from: 25 },
];
const DAY_BOARDS: BoardId[] = ['dots', 'books', 'stars', 'flowers', 'windows'];
/** A dark card beside a dark scene reads as one block. */
const NIGHT_BOARDS: BoardId[] = ['books', 'flowers', 'windows'];
const SEASONS: Weather[] = ['snow', 'petals', 'sun', 'leaves'];

type Line = [plain: string, italic: string];
const LONG_LINES: Line[] = [['It’s quietly', 'adding up.'], ['Look at that', 'climb.'], ['One piece', 'at a time.'], ['This is', 'all you.']];
const SHORT_LINES: Line[] = [['You’ve', 'started.'], ['First steps,', 'taken.'], ['And you’re', 'off.']];

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export interface Look { scene: SceneId; board: BoardId; weather: Weather | null; line: Line }

/** Whole months since the start when today is that same day of the month, otherwise 0. */
function monthsToday(startedAt: string | null, now: Date) {
  if (!startedAt) return 0;
  const start = new Date(startedAt);
  if (start.getUTCDate() !== now.getUTCDate()) return 0;
  return (now.getUTCFullYear() - start.getUTCFullYear()) * 12 + now.getUTCMonth() - start.getUTCMonth();
}

/**
 * Same numbers, different day out. Everything comes from the payload, so server and browser draw the same
 * thing. The turn moves on every three hours and with every finished piece, so what follows is always new.
 */
export function pickLook(progress: HomeProgress, { count, isLong, boardFull }: { count: number; isLong: boolean; boardFull: boolean }): Look {
  const now = new Date(progress.now);
  const turn = Math.floor(now.getTime() / (3 * HOUR)) + count;
  const scenes = ROTATION.filter((scene) => count >= scene.from);
  const lines = isLong ? LONG_LINES : SHORT_LINES;
  const quiet = progress.lastLearnedAt ? now.getTime() - new Date(progress.lastLearnedAt).getTime() : 0;

  const withBoard = (scene: SceneId, weather: Weather | null, line: Line): Look => {
    const boards = SCENES[scene].night ? NIGHT_BOARDS : DAY_BOARDS;
    // Shift by one each time the scenes come round, so a scene is not always beside the same board.
    return { scene, weather, line, board: boards[(turn + Math.floor(turn / scenes.length)) % boards.length] };
  };
  const scene = scenes[turn % scenes.length].id;
  const line = lines[turn % lines.length];

  const month = now.getUTCMonth();
  const date = now.getUTCDate();
  if ((month === 11 && date === 31) || (month === 0 && date === 1)) return withBoard('rocket', 'fireworks', ['Happy', 'new year.']);
  if (boardFull && quiet < DAY) return withBoard('podium', 'confetti', ['Look at', 'you go.']);
  const months = monthsToday(progress.startedAt, now);
  if (months > 0) {
    const [amount, unit] = months % 12 === 0 ? [months / 12, 'year'] : [months, 'month'];
    return withBoard(scene, 'confetti', [`${amount} ${unit}${amount === 1 ? '' : 's'}`, 'since you began.']);
  }
  const season = SEASONS[Math.floor(((month + 1) % 12) / 3)];
  // Weather visits every other turn. A sun does not belong in a night sky.
  const weather = turn % 2 === 0 && !(season === 'sun' && SCENES[scene].night) ? season : null;
  return withBoard(scene, weather, quiet > 7 * DAY ? ['Good to', 'see you again.'] : line);
}
