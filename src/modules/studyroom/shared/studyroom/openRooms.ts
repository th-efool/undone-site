/**
 * Rooms that are always running. Nobody owns them and nobody has to be in them: their round is worked out from the clock on the wall,
 * so everybody who walks in at 14:10 sees the same time left and nothing has to run on a server.
 */
export interface OpenRoom {
  slug: string;
  title: string;
  line: string;
  sceneId: string;
  /** The place drawn for inside the room, by day and in the evening. */
  place: string;
  soundId: string | null;
  focusMinutes: number;
  breakMinutes: number;
  /** Shifts the round, so one of the rooms is always about to start. */
  offsetMinutes: number;
}

export const OPEN_ROOMS: readonly OpenRoom[] = [
  { slug: 'lake-lodge', title: 'Lake Lodge', line: 'Long quiet rounds', sceneId: 'lake-lodge', place: 'lake', soundId: null, focusMinutes: 50, breakMinutes: 10, offsetMinutes: 0 },
  { slug: 'harbour', title: 'The Harbour', line: 'Short rounds by the sea', sceneId: 'seaside', place: 'harbour', soundId: 'ocean-waves', focusMinutes: 25, breakMinutes: 5, offsetMinutes: 0 },
  { slug: 'rainy-town', title: 'Rainy Town', line: 'Short rounds in the rain', sceneId: 'rainy-window', place: 'town', soundId: 'rain', focusMinutes: 25, breakMinutes: 5, offsetMinutes: 15 },
  { slug: 'snow-cabin', title: 'Snow Cabin', line: 'Warm and unhurried', sceneId: 'cozy-fireplace', place: 'cabin', soundId: 'fireplace', focusMinutes: 40, breakMinutes: 10, offsetMinutes: 25 },
  { slug: 'night-shift', title: 'Night Shift', line: 'Deep work, any hour', sceneId: 'night-sky', place: 'hill', soundId: 'brown-noise', focusMinutes: 50, breakMinutes: 10, offsetMinutes: 30 },
];

/** An always-open room has no owner; a room somebody made under the same address is just their room. */
export function openRoomOf(room: { slug?: string | null; ownerId?: string | null } | null | undefined): OpenRoom | null {
  if (!room || room.ownerId) return null;
  return OPEN_ROOMS.find(({ slug }) => slug === room.slug) ?? null;
}

export interface Round {
  phase: 'focus' | 'break';
  startedAt: number;
  endsAt: number;
}

const MINUTE = 60_000;
export function roundAt({ focusMinutes, breakMinutes, offsetMinutes }: OpenRoom, now: number): Round {
  const cycle = (focusMinutes + breakMinutes) * MINUTE;
  const start = Math.floor((now - offsetMinutes * MINUTE) / cycle) * cycle + offsetMinutes * MINUTE;
  const rest = start + focusMinutes * MINUTE;
  return now < rest ? { phase: 'focus', startedAt: start, endsAt: rest } : { phase: 'break', startedAt: rest, endsAt: start + cycle };
}

/** GET /api/studyroom/open */
export interface OpenRoomNow {
  slug: string;
  here: number;
  /** A few of them, newest last. */
  faces: { id: string; name: string; image: string | null }[];
}

/** GET /api/studyroom/progress */
export interface StudyProgress {
  /** Everything ever studied with the timer. One minute is one point. */
  totalMinutes: number;
  todayMinutes: number;
  todayRounds: number;
  streak: number;
  longestStreak: number;
  /** Oldest day first, today last. */
  week: { day: string; done: boolean; minutes: number }[];
}

/** Level 2 needs an hour, and every level after that half an hour more than the one before. */
export function levelOf(totalMinutes: number): { level: number; into: number; needs: number } {
  let level = 1;
  let into = totalMinutes;
  let needs = 60;
  while (into >= needs) { into -= needs; level += 1; needs += 30; }
  return { level, into, needs };
}
