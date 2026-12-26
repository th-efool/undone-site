import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';

export type PieceKey = { cohortId: string; lessonId: string; chunkId: string };
export const pieceKey = (piece: PieceKey) => `${piece.cohortId}:${piece.lessonId}:${piece.chunkId}`;

/**
 * Which of these pieces exist in that lesson of that cohort, and may be read by this person. Only the answer leaves Postgres, never the text.
 * The access rule is `accessibleCohortWhere` in SQL; `pieces.test.ts` holds the two together.
 */
export async function findPieces(userId: string, pieces: PieceKey[]): Promise<Set<string>> {
  const rows = await prisma.$queryRaw<PieceKey[]>`
    SELECT k.cohort AS "cohortId", k.lesson AS "lessonId", k.chunk AS "chunkId"
    FROM unnest(${pieces.map((piece) => piece.cohortId)}::text[], ${pieces.map((piece) => piece.lessonId)}::text[], ${pieces.map((piece) => piece.chunkId)}::text[]) AS k(cohort, lesson, chunk)
    JOIN lessons l ON l.id = k.lesson
    JOIN seasons s ON s.id = l."seasonId" AND s."cohortId" = k.cohort
    JOIN cohorts c ON c.id = s."cohortId"
    WHERE (c."creatorId" = ${userId} OR (c."isPublished" AND (
        c.visibility = 'PUBLIC' OR EXISTS (SELECT 1 FROM cohort_members m WHERE m."cohortId" = c.id AND m."userId" = ${userId}))))
      AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(l.chunks) = 'array' THEN l.chunks ELSE '[]'::jsonb END) AS p
        WHERE btrim(COALESCE(p->>'id', p->>'chunkId')) = k.chunk)`;
  return new Set(rows.map(pieceKey));
}

export type PublishedLesson = { seasonId: string; lessonId: string; ids: string[] };

/** The pieces of a cohort's published lessons in curriculum order, ids only. Lessons without pieces are left out. */
export async function publishedPieces(cohortId: string): Promise<PublishedLesson[]> {
  const rows = await prisma.$queryRaw<PublishedLesson[]>`
    SELECT s.id AS "seasonId", l.id AS "lessonId", ARRAY(
      SELECT btrim(COALESCE(p.piece->>'id', p.piece->>'chunkId'))
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(l.chunks) = 'array' THEN l.chunks ELSE '[]'::jsonb END) WITH ORDINALITY AS p(piece, place)
      WHERE btrim(COALESCE(p.piece->>'id', p.piece->>'chunkId')) <> ''
      ORDER BY CASE WHEN jsonb_typeof(p.piece->'order') = 'number' THEN (p.piece->>'order')::numeric ELSE 0 END, p.place
    ) AS ids
    FROM lessons l JOIN seasons s ON s.id = l."seasonId"
    WHERE s."cohortId" = ${cohortId} AND l."isPublished"
    ORDER BY s."order", s.id, l."order", l.id`;
  return rows.map((row) => ({ ...row, ids: [...new Set(row.ids)] })).filter((row) => row.ids.length > 0);
}
