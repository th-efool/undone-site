import { z } from 'zod';
import { findPieces, pieceKey } from '@/src/modules/cohort/server/progress/pieces';
import { clampWatched, watchedFields } from '@/src/modules/cohort/server/progress/watched';
import type { DayStep, Ended } from '@/src/modules/social/shared/contracts';
import { NextResponse } from 'next/server';
import { auth } from '@/src/server/infrastructure/auth/auth.config';
import { recordLearning } from '@/src/modules/social/server/activity';
import { timeZoneOf } from '@/src/modules/social/server/session';
import {
  ChunkProgressService,
  ProgressStorageError,
  type ChunkStatus,
  type UpdateChunkProgressInput,
} from '@/src/modules/cohort/server/progress/chunkProgress.service';

const idSchema = z.union([z.string(), z.number()])
  .transform(val => String(val).trim())
  .refine(val => val.length >= 1 && val.length <= 128, {
    message: 'Identifier must be between 1 and 128 characters',
  });

const chunkStatusSchema = z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED']);

const watchedSecondsSchema = z.number().refine(n => Number.isFinite(n) && n >= 0, {
  message: 'watchedSeconds must be a finite non-negative number',
});

const totalSecondsSchema = z.number().refine(n => Number.isFinite(n) && n > 0, {
  message: 'totalSeconds must be a finite positive number',
});

const singleItemSchema = z.object({
  chunkId: idSchema.optional(),
  id: idSchema.optional(),
  lessonId: idSchema,
  cohortId: idSchema,
  watchedSeconds: watchedSecondsSchema,
  totalSeconds: totalSecondsSchema,
  forceStatus: chunkStatusSchema.optional(),
  ...watchedFields,
  tap: z.boolean().optional().catch(undefined),
}).refine(data => !!(data.chunkId || data.id), {
  message: 'chunkId or id is required',
}).transform(data => ({
  chunkId: (data.chunkId ?? data.id)!,
  lessonId: data.lessonId,
  cohortId: data.cohortId,
  watchedSeconds: data.watchedSeconds,
  totalSeconds: data.totalSeconds,
  forceStatus: data.forceStatus as ChunkStatus | undefined,
  ...clampWatched(data, data.totalSeconds),
  ...(data.tap === undefined ? {} : { tap: data.tap }),
}));

/** No single piece counts for more than half an hour of the day's goal. */
const MAX_PIECE_SECONDS = 1800;
type Finished = { cohortId: string; chunkId: string; totalSeconds: number };
type Today = { day: DayStep | null; ended: Ended | null };

/** What the finished pieces did to today's light. Saving progress never depends on it. */
async function countToday(userId: string, finished: Finished[]): Promise<Today> {
  let today: Today = { day: null, ended: null };
  if (!finished.length) return today;
  try {
    const timeZone = await timeZoneOf();
    for (const cohortId of new Set(finished.map(piece => piece.cohortId))) {
      const pieces = finished.filter(piece => piece.cohortId === cohortId);
      const seconds = pieces.reduce((sum, piece) => sum + Math.min(piece.totalSeconds, MAX_PIECE_SECONDS), 0);
      const learned = await recordLearning({
        userId, timeZone, cohortId, chunkIds: pieces.map(piece => piece.chunkId), pieces: pieces.length, seconds: Math.round(seconds),
      });
      if (!learned) continue;
      const { ended, ...day } = learned;
      today = { day, ended };
    }
    return today;
  } catch (error) {
    console.error('[API Chunk Progress] today was not counted:', error);
    return today;
  }
}

const batchPayloadSchema = z.object({
  batch: z.array(singleItemSchema).max(200).optional(),
  updates: z.array(singleItemSchema).max(200).optional(),
}).refine(data => data.batch !== undefined || data.updates !== undefined, {
  message: 'batch or updates array is required',
}).transform(data => (data.batch ?? data.updates)!);

export async function POST(req: Request) {
  try {
    const session = await auth();
    const userId = session?.user?.id;

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Missing required chunk identifiers' }, { status: 400 });
    }

    const raw = body as Record<string, unknown>;

    // 1. Single chunk update branch
    if ((raw.chunkId !== undefined || raw.id !== undefined) && raw.batch === undefined && raw.updates === undefined) {
      const parsed = singleItemSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json(
          { error: 'Missing required chunk identifiers', details: parsed.error.flatten() },
          { status: 400 }
        );
      }

      const item = parsed.data;

      if (!(await findPieces(userId, [item])).size) {
        return NextResponse.json({ error: 'Chunk not found' }, { status: 404 });
      }

      const { progress, firstTime } = await ChunkProgressService.recordProgress({ userId, ...item });

      const { day, ended } = await countToday(userId, firstTime ? [item] : []);
      return NextResponse.json({ success: true, progress, day, ended });
    }

    // 2. Batch chunk update branch
    if (raw.batch !== undefined || raw.updates !== undefined) {
      const parsed = batchPayloadSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json(
          { error: 'Missing required chunk identifiers in batch', details: parsed.error.flatten() },
          { status: 400 }
        );
      }

      const items = parsed.data;

      if (items.length === 0) {
        const result = await ChunkProgressService.recordProgressBatch([]);
        return NextResponse.json({
          success: true,
          count: result.count,
          completed: result.completedIds,
        });
      }

      const known = await findPieces(userId, items);

      // Reject entire batch if any chunk is missing or inaccessible
      const missingItem = items.find(item => !known.has(pieceKey(item)));
      if (missingItem) {
        return NextResponse.json({ error: 'Chunk not found or inaccessible' }, { status: 404 });
      }

      const validInputs: UpdateChunkProgressInput[] = items.map(item => ({ userId, ...item }));

      const result = await ChunkProgressService.recordProgressBatch(validInputs);
      const firstTime = new Set(result.firstTimeIds);
      const finished = items.filter(item => firstTime.delete(item.chunkId));

      return NextResponse.json({
        success: true,
        count: result.count,
        completed: result.completedIds,
        day: (await countToday(userId, finished)).day,
      });
    }

    return NextResponse.json({ error: 'Missing required chunk identifiers' }, { status: 400 });
  } catch (error) {
    if (error instanceof ProgressStorageError) {
      return NextResponse.json(
        { error: 'Progress could not be saved. Please retry.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('[API Chunk Progress Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
