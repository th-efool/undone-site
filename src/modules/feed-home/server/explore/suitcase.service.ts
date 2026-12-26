import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { ChunkProgressService } from '@/src/modules/cohort/server/progress/chunkProgress.service';
import { UserCohortConfig } from '@/src/server/database/mongo/models/UserCohortConfig';
import { normalizeCohortId } from '../home/cohortOrder.service';
import type { Trip } from '@/src/modules/feed-home/shared/explore/suitcase';
import { isLessonCompleted } from '../home/home.service';

interface LessonRow {
  id: string;
  cohortId: string;
  title: string;
  primaryTopic: string | null;
  categories: string[];
  tags: string[];
  /** Ids only: the pieces' texts stay in the database. */
  chunks: unknown;
  status: string | null;
  savedAt: Date | null;
}

/** How far the learner is in every cohort they started and did not leave. What they finished stays theirs, left or not. "Finished" means what it means on Home. */
export async function loadTrips(userId: string): Promise<Trip[]> {
  const progress = await ChunkProgressService.getUserProgressMap(userId);
  const saved = [...progress.values()].filter((piece) => piece.status === 'COMPLETED');
  const started = [...new Set(saved.map((piece) => piece.cohortId))];
  const lessons = await prisma.$queryRaw<LessonRow[]>`
    SELECT l.id, c.id AS "cohortId", c.title, c."primaryTopic", c.categories, c.tags, p.status::text AS status, p."updatedAt" AS "savedAt",
      CASE WHEN jsonb_typeof(l.chunks) = 'array' THEN (
        SELECT jsonb_agg(jsonb_build_object('id', COALESCE(NULLIF(piece->'id', 'null'::jsonb), piece->'chunkId')))
        FROM jsonb_array_elements(l.chunks) AS piece
      ) ELSE l.chunks END AS chunks
    FROM cohorts c
    JOIN seasons s ON s."cohortId" = c.id
    JOIN lessons l ON l."seasonId" = s.id
    LEFT JOIN lesson_progress p ON p."lessonId" = l.id AND p."userId" = ${userId}
    WHERE c.id = ANY(${started}) OR c.id IN (
      SELECT s2."cohortId" FROM lesson_progress p2
      JOIN lessons l2 ON l2.id = p2."lessonId"
      JOIN seasons s2 ON s2.id = l2."seasonId"
      WHERE p2."userId" = ${userId} AND p2.status = 'COMPLETED' AND (l2.chunks IS NULL OR l2.chunks IN ('null'::jsonb, '[]'::jsonb))
    )`;

  // Leaving marks a cohort as hidden.
  const hidden = await UserCohortConfig.find({ userId, isHidden: true }, { _id: 0, cohortId: 1 }).lean().exec();
  const left = new Set(hidden.map(({ cohortId }) => normalizeCohortId(cohortId, userId)));

  const last = new Map<string, number>();
  const touch = (cohortId: string, time: Date | null | undefined) => {
    if (time) last.set(cohortId, Math.max(last.get(cohortId) ?? 0, new Date(time).getTime()));
  };
  for (const piece of saved) touch(piece.cohortId, piece.completedAt ?? piece.lastWatchedAt);

  const trips = new Map<string, Trip>();
  for (const { id, cohortId, title, primaryTopic, categories, tags, chunks, status, savedAt } of lessons) {
    const trip = trips.get(cohortId) ?? { cohortId, title, primaryTopic, categories, tags: tags.slice(0, 8), done: 0, total: 0, finishedAt: null };
    trips.set(cohortId, trip);
    trip.total += 1;
    if (isLessonCompleted({ id, chunks, progress: status ? [{ status }] : [] }, cohortId, progress)) {
      trip.done += 1;
      if (!chunks) touch(cohortId, savedAt);
    }
  }
  return [...trips.values()].filter((trip) => trip.done === trip.total || !left.has(trip.cohortId)).map((trip) => ({
    ...trip,
    finishedAt: trip.done === trip.total ? new Date(last.get(trip.cohortId) ?? Date.now()).toISOString() : null,
  }));
}
