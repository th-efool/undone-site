import { z } from 'zod';

/** What the player really saw of a piece. `watchedSeconds` stays the piece's length once it is finished; the honest numbers live here. */
export interface Watched {
  /** Real seconds played, or a reading open and visible. */
  sec?: number;
  /** Furthest second reached, counted from the start of the piece. */
  pos?: number;
  /** How often they went back five seconds or more, and where they landed the last time. */
  back?: number;
  backAt?: number;
}

// A strange number is dropped; it never stops a finished piece from being saved.
const count = z.number().optional().catch(undefined);
export const watchedFields = { sec: count, pos: count, back: count, backAt: count };

const within = (value: number | undefined, max: number) =>
  value === undefined ? undefined : Math.round(Math.min(Math.max(0, value), max));

export function clampWatched({ sec, pos, back, backAt }: Watched, total: number): Watched {
  const clamped = { sec: within(sec, total * 3), pos: within(pos, total), back: within(back, 20), backAt: within(backAt, total) };
  return Object.fromEntries(Object.entries(clamped).filter(([, value]) => value !== undefined));
}

/** Nobody learns more than an hour in an hour. A finish always counts; only the seconds that cannot have passed do not. */
export const MOST_SECONDS = 3600;
export function withinTime<T extends { sec?: number }>(pieces: T[], left: number): T[] {
  return pieces.map((piece) => {
    if (piece.sec === undefined) return piece;
    const sec = Math.min(piece.sec, left);
    left -= sec;
    return { ...piece, sec };
  });
}

const id = z.union([z.string(), z.number()]).transform((value) => String(value).trim()).refine((value) => value.length >= 1 && value.length <= 128);

/** Pieces left before the end. They ride along with the player's sign of life, so anything wrong with them only drops them. */
export const leftSchema = z.array(
  z.object({ chunkId: id, lessonId: id, cohortId: id, total: z.number().positive().max(86_400), ...watchedFields, sec: z.number().min(3) })
    .transform(({ chunkId, lessonId, cohortId, total, ...watched }) => ({ chunkId, lessonId, cohortId, total, ...clampWatched(watched, total) })),
).max(20).optional().catch(undefined);
export type LeftPiece = NonNullable<z.infer<typeof leftSchema>>[number];
