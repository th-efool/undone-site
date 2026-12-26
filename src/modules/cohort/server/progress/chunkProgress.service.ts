import { UserChunkProgress } from '@/src/server/database/mongo/models/UserChunkProgress';
import { connectToMongoDB } from '@/src/server/infrastructure/db/mongodb/client';
import { findPieces, pieceKey } from './pieces';
import { MOST_SECONDS, withinTime, type LeftPiece, type Watched } from './watched';

export type ChunkStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED';

export class ProgressStorageError extends Error {
  constructor(message = 'Progress storage is unavailable', options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ProgressStorageError';
  }
}

export interface UpdateChunkProgressInput extends Watched {
  userId: string;
  chunkId: string;
  lessonId: string;
  cohortId: string;
  watchedSeconds: number;
  totalSeconds: number;
  forceStatus?: ChunkStatus;
  tap?: boolean;
}

/** Counters only grow; where they last went back is simply the latest. */
function watchedUpdate({ sec, pos, back, backAt }: Watched) {
  const max = Object.fromEntries(Object.entries({ sec, pos, back }).filter(([, value]) => value !== undefined));
  return { set: backAt === undefined ? {} : { backAt }, max: Object.keys(max).length ? { $max: max } : {} };
}

const isDuplicate = (error: unknown) => (error as { code?: unknown } | null)?.code === 11000;

type Write = Parameters<typeof UserChunkProgress.bulkWrite>[0][number];

/** Writes everything it can and returns the places of the writes that hit a row which is already there. */
async function writeAll(operations: Write[]): Promise<number[]> {
  try {
    await UserChunkProgress.bulkWrite(operations, { ordered: false });
    return [];
  } catch (error) {
    const failed = (error as { writeErrors?: { index: number; code?: number }[] }).writeErrors;
    if (!Array.isArray(failed) || !failed.length || !failed.every(isDuplicate)) throw error;
    return failed.map(({ index }) => index);
  }
}

/** Everything the feed, Home and the suitcase read; notes and counters stay where they are. */
const PROGRESS_FIELDS = {
  _id: 0, chunkId: 1, lessonId: 1, cohortId: 1, status: 1, watchedSeconds: 1, totalSeconds: 1, sec: 1, pos: 1, lastWatchedAt: 1, completedAt: 1,
} as const;

export class ChunkProgressService {
  static isEligibleForAutoCompletion(
    currentTime: number,
    totalSeconds: number,
    thresholdSeconds = 15
  ): boolean {
    if (totalSeconds <= 0) return false;
    const remainingSeconds = totalSeconds - currentTime;
    const percentWatched = currentTime / totalSeconds;
    
    const effectiveThreshold = Math.min(thresholdSeconds, totalSeconds * 0.15);
    // Auto-complete if they watched 85%, OR if they are within the threshold and watched at least 50%
    return percentWatched >= 0.85 || (remainingSeconds <= effectiveThreshold && percentWatched >= 0.50);
  }

  static computeStatus(
    currentStatus: ChunkStatus | null,
    currentTime: number,
    totalSeconds: number,
    forceStatus?: ChunkStatus
  ): ChunkStatus {
    if (forceStatus) return forceStatus;
    if (currentStatus === 'COMPLETED') return 'COMPLETED';

    if (this.isEligibleForAutoCompletion(currentTime, totalSeconds)) {
      return 'COMPLETED';
    }
    if (currentTime >= 3) {
      return 'IN_PROGRESS';
    }
    return currentStatus || 'NOT_STARTED';
  }

  /** How much of the last hour is not taken up by other pieces yet: in seconds really seen, and in the length of finished pieces. */
  static async timeLeft(userId: string, chunkIds: string[]): Promise<{ sec: number; total: number }> {
    if (!process.env.MONGODB_URI) throw new ProgressStorageError('Missing MONGODB_URI configuration');
    try {
      await connectToMongoDB();
      const [used] = await UserChunkProgress.aggregate<{ sec: number; total: number }>([
        { $match: { userId, lastWatchedAt: { $gt: new Date(Date.now() - MOST_SECONDS * 1000) }, chunkId: { $nin: chunkIds } } },
        { $group: { _id: null, sec: { $sum: '$sec' }, total: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, '$totalSeconds', 0] } } } },
      ]).exec();
      return { sec: Math.max(0, MOST_SECONDS - (used?.sec ?? 0)), total: Math.max(0, MOST_SECONDS - (used?.total ?? 0)) };
    } catch (error) {
      throw new ProgressStorageError('Failed to read progress', { cause: error });
    }
  }

  /** `firstTime` is true only when this write completed a piece that was never completed before. */
  static async recordProgress(input: UpdateChunkProgressInput) {
    const {
      userId,
      chunkId,
      lessonId,
      cohortId,
      watchedSeconds,
      totalSeconds,
      forceStatus,
      tap,
    } = input;

    if (!process.env.MONGODB_URI) {
      throw new ProgressStorageError('Missing MONGODB_URI configuration');
    }

    try {
      await connectToMongoDB();

      const existing = await UserChunkProgress.findOne({ userId, chunkId }).lean().exec();

      const effectiveWatched = Math.max(existing?.watchedSeconds ?? 0, watchedSeconds);
      const effectiveTotal = totalSeconds > 0 ? totalSeconds : (existing?.totalSeconds ?? 0);

      const nextStatus = this.computeStatus(
        (existing?.status as ChunkStatus) || null,
        effectiveWatched,
        effectiveTotal,
        forceStatus
      );
      
      const now = new Date();
      const watched = watchedUpdate(input);
      const set = {
        userId,
        chunkId,
        lessonId,
        cohortId,
        status: nextStatus,
        watchedSeconds: effectiveWatched,
        totalSeconds: effectiveTotal,
        lastWatchedAt: now,
        ...watched.set,
      };

      if (nextStatus === 'COMPLETED' && existing?.status !== 'COMPLETED' && !existing?.completedAt) {
        // Only a row that was never finished matches, so of two finishes at the same moment one is the first.
        const finish = (upsert: boolean) => UserChunkProgress.findOneAndUpdate(
          { userId, chunkId, completedAt: null, status: { $ne: 'COMPLETED' } },
          { $set: { ...set, completedAt: now, ...(tap === undefined ? {} : { tap }) }, ...watched.max },
          { upsert, returnDocument: 'after' }
        );
        const first = await finish(true).catch((error: unknown) => {
          // Somebody else's write made the row in the meantime. It may only have been a half-watched one.
          if (isDuplicate(error)) return finish(false);
          throw error;
        });
        if (first) return { progress: first, firstTime: true };
      }

      const updatedProgress = await UserChunkProgress.findOneAndUpdate(
        { userId, chunkId },
        { $set: set, ...watched.max },
        { upsert: true, returnDocument: 'after' }
      );

      if (!updatedProgress) {
        throw new ProgressStorageError('Progress write returned no document');
      }

      // Retained chunk progress is canonical in Mongo; Home derives lesson completion from retained chunk progress.
      return { progress: updatedProgress, firstTime: false };
    } catch (err) {
      if (err instanceof ProgressStorageError) {
        throw err;
      }
      console.warn('[ChunkProgressService] Failed to record progress:', (err as Error).message);
      throw new ProgressStorageError('Failed to record progress', { cause: err });
    }
  }

  static async recordProgressBatch(
    inputs: UpdateChunkProgressInput[]
  ): Promise<{ count: number; completedIds: string[]; firstTimeIds: string[] }> {
    if (!inputs.length) {
      return { count: 0, completedIds: [], firstTimeIds: [] };
    }

    if (!process.env.MONGODB_URI) {
      throw new ProgressStorageError('Missing MONGODB_URI configuration');
    }

    try {
      // Group/deduplicate inputs by `${input.userId}:${input.chunkId}` to take latest/maximum progress
      const deduplicated = new Map<string, UpdateChunkProgressInput>();
      for (const input of inputs) {
        const key = `${input.userId}:${input.chunkId}`;
        const existingInput = deduplicated.get(key);
        if (!existingInput) {
          deduplicated.set(key, { ...input });
        } else {
          deduplicated.set(key, {
            ...existingInput,
            ...input,
            ...Object.fromEntries((['sec', 'pos', 'back'] as const)
              .filter((key) => existingInput[key] !== undefined || input[key] !== undefined)
              .map((key) => [key, Math.max(existingInput[key] ?? 0, input[key] ?? 0)])),
            backAt: input.backAt ?? existingInput.backAt,
            watchedSeconds: Math.max(existingInput.watchedSeconds || 0, input.watchedSeconds || 0),
            totalSeconds: input.totalSeconds > 0 ? input.totalSeconds : (existingInput.totalSeconds || 0),
            forceStatus: input.forceStatus || existingInput.forceStatus,
          });
        }
      }

      const uniqueInputs = Array.from(deduplicated.values());
      if (!uniqueInputs.length) {
        return { count: 0, completedIds: [], firstTimeIds: [] };
      }

      await connectToMongoDB();

      const chunkIds = uniqueInputs.map((i) => i.chunkId);
      const existingList = await UserChunkProgress.find({
        userId: inputs[0].userId,
        chunkId: { $in: chunkIds },
      })
        .lean()
        .exec();

      type ExistingProgress = {
        chunkId: string;
        watchedSeconds?: number;
        totalSeconds?: number;
        completedAt?: Date | null;
        status?: string;
      };
      const existingMap = new Map<string, ExistingProgress>(
        (existingList as ExistingProgress[]).map((p) => [p.chunkId, p])
      );

      const operations: Write[] = [];
      const completedIds: string[] = [];
      const firstTimeIds: string[] = [];

      for (const input of uniqueInputs) {
        const existing = existingMap.get(input.chunkId);
        const effectiveWatched = Math.max(existing?.watchedSeconds ?? 0, input.watchedSeconds);
        const effectiveTotal = input.totalSeconds > 0 ? input.totalSeconds : (existing?.totalSeconds ?? 0);

        const nextStatus = this.computeStatus(
          (existing?.status as ChunkStatus) || null,
          effectiveWatched,
          effectiveTotal,
          input.forceStatus
        );

        const isNewlyCompleted =
          nextStatus === 'COMPLETED' &&
          existing?.status !== 'COMPLETED';

        if (isNewlyCompleted) {
          completedIds.push(input.chunkId);
        }
        const isFirstTime = isNewlyCompleted && !existing?.completedAt;
        const watched = watchedUpdate(input);

        operations.push({
          updateOne: {
            filter: {
              userId: input.userId,
              chunkId: input.chunkId,
              ...(isFirstTime ? { completedAt: null, status: { $ne: 'COMPLETED' as const } } : {}),
            },
            update: {
              $set: {
                userId: input.userId,
                chunkId: input.chunkId,
                lessonId: input.lessonId,
                cohortId: input.cohortId,
                status: nextStatus,
                watchedSeconds: effectiveWatched,
                totalSeconds: effectiveTotal,
                lastWatchedAt: new Date(),
                ...watched.set,
                ...(isFirstTime ? { completedAt: new Date(), ...(input.tap === undefined ? {} : { tap: input.tap }) } : {}),
              },
              ...watched.max,
            },
            upsert: true,
          },
        });
        if (isFirstTime) firstTimeIds.push(input.chunkId);
      }

      // A first finish that finds the row finished by somebody else in the meantime was not the first.
      const clashed = await writeAll(operations);
      const again = clashed.length ? await writeAll(clashed.map((place) => operations[place])) : [];
      const beaten = new Set(again.map((place) => uniqueInputs[clashed[place]].chunkId));

      return { count: operations.length, completedIds, firstTimeIds: firstTimeIds.filter((id) => !beaten.has(id)) };
    } catch (err) {
      if (err instanceof ProgressStorageError) {
        throw err;
      }
      console.warn('[ChunkProgressService] Failed to record progress batch:', (err as Error).message);
      throw new ProgressStorageError('Failed to record progress batch', { cause: err });
    }
  }

  /** Pieces somebody left before the end. A finished piece stays finished, and one they watched for a while does not become skipped. */
  static async recordLeft(userId: string, pieces: LeftPiece[]) {
    const [known, room] = await Promise.all([findPieces(userId, pieces), this.timeLeft(userId, pieces.map((piece) => piece.chunkId))]);
    const now = new Date();
    const operations = withinTime(pieces.filter((piece) => known.has(pieceKey(piece))), room.sec).map(({ chunkId, lessonId, cohortId, total, ...seen }) => {
      const skipped = (seen.sec ?? 0) < 10 && total > 30;
      const watched = watchedUpdate(seen);
      return {
        updateOne: {
          filter: { userId, chunkId, status: { $nin: skipped ? ['COMPLETED' as const, 'IN_PROGRESS' as const] : ['COMPLETED' as const] } },
          update: {
            $set: { lessonId, cohortId, status: skipped ? 'SKIPPED' as const : 'IN_PROGRESS' as const, totalSeconds: total, lastWatchedAt: now, ...watched.set },
            ...watched.max,
          },
          upsert: true,
        },
      };
    });
    if (operations.length) await writeAll(operations);
  }

  static async getUserProgressMap(userId: string, chunkIds?: string[]) {
    if (!process.env.MONGODB_URI) {
      throw new ProgressStorageError('Missing MONGODB_URI configuration');
    }
    try {
      await connectToMongoDB();
      const list = await UserChunkProgress.find({ userId, ...(chunkIds ? { chunkId: { $in: chunkIds } } : {}) }, PROGRESS_FIELDS).lean().exec();
      return new Map(list.map((p) => [p.chunkId, p]));
    } catch (err) {
      if (err instanceof ProgressStorageError) {
        throw err;
      }
      console.warn('[ChunkProgressService] Failed to get user progress map:', (err as Error).message);
      throw new ProgressStorageError('Failed to get user progress map', { cause: err });
    }
  }
}
