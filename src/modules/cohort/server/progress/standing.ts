import 'server-only';
import { connectToMongoDB } from '@/src/server/infrastructure/db/mongodb/client';
import { UserChunkProgress } from '@/src/server/database/mongo/models/UserChunkProgress';
import type { CohortStanding } from '@/src/modules/cohort/shared/standing';
import { publishedPieces } from './pieces';

/** The published lessons, with what this person finished in each. Rows of pieces that no longer exist fall out here. */
async function finishedByLesson(userId: string | null, cohortId: string) {
  const [lessons, rows] = await Promise.all([
    publishedPieces(cohortId),
    userId === null ? [] : connectToMongoDB().then(() => UserChunkProgress
      .find({ userId, cohortId, status: 'COMPLETED' }, { _id: 0, chunkId: 1, lessonId: 1, completedAt: 1, lastWatchedAt: 1 })
      .lean().exec()),
  ]);
  const finished = new Map(rows.map((row) => [`${row.lessonId}:${row.chunkId}`, new Date(row.completedAt ?? row.lastWatchedAt)]));
  return lessons.map((lesson) => {
    const pieces = lesson.ids.map((id) => ({ id, at: finished.get(`${lesson.lessonId}:${id}`) }));
    return { ...lesson, pieces, next: pieces.find((piece) => !piece.at)?.id ?? null };
  });
}

/** Null for the shared guest account: what it saved is not one person's. */
export async function cohortStanding(userId: string | null, cohortId: string): Promise<CohortStanding> {
  const lessons = await finishedByLesson(userId, cohortId);
  let last: { lessonId: string; chunkId: string; at: Date } | null = null;
  for (const { lessonId, pieces } of lessons) {
    for (const { id, at } of pieces) if (at && (!last || at > last.at)) last = { lessonId, chunkId: id, at };
  }
  const from = Math.max(0, lessons.findIndex((lesson) => lesson.lessonId === last?.lessonId));
  const open = [...lessons.slice(from), ...lessons.slice(0, from)].find((lesson) => lesson.next);
  return {
    lessons: Object.fromEntries(lessons.map(({ lessonId, pieces, next }) => [lessonId, { done: pieces.filter((piece) => piece.at).length, total: pieces.length, next }])),
    last: last && { ...last, at: last.at.toISOString() },
    next: open ? { lessonId: open.lessonId, chunkId: open.next! } : null,
    finished: lessons.length > 0 && !open,
  };
}

/** What is complete now that these pieces are: the whole cohort, and which of their seasons. */
export async function whatEnded(userId: string, cohortId: string, chunkIds: string[]): Promise<{ finished: boolean; seasons: string[] }> {
  const lessons = await finishedByLesson(userId, cohortId);
  const touched = new Set(lessons.filter((lesson) => lesson.ids.some((id) => chunkIds.includes(id))).map((lesson) => lesson.seasonId));
  return {
    finished: lessons.length > 0 && lessons.every((lesson) => !lesson.next),
    seasons: [...touched].filter((seasonId) => lessons.every((lesson) => lesson.seasonId !== seasonId || !lesson.next)),
  };
}
