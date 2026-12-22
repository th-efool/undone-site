import { unstable_cache } from 'next/cache';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { EXPLORE_CATALOG_TAG, type ExploreBite, type ExploreCatalog } from '@/src/modules/feed-home/shared/explore/contracts';

/** The whole catalogue is one payload. Past this many cohorts, search has to move to the server. */
export const EXPLORE_CATALOG_LIMIT = 500;
const BLURB_LENGTH = 180;
/** Pieces in the feed preview, taken from at most this many of the newest cohorts. */
const BITES = 24;

/** Every public cohort, newest first. Lengths are summed in SQL so lesson rows never leave the database. */
export async function loadExploreCatalog(): Promise<ExploreCatalog> {
  const [rows, lengths, crowds, bites] = await Promise.all([
    prisma.cohort.findMany({
      where: { isPublished: true, visibility: 'PUBLIC' },
      orderBy: [{ publishedAt: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
      take: EXPLORE_CATALOG_LIMIT,
      select: {
        id: true,
        title: true,
        subtitle: true,
        description: true,
        coverImage: true,
        difficulty: true,
        primaryTopic: true,
        categories: true,
        tags: true,
        publishedAt: true,
        createdAt: true,
        creator: { select: { name: true, image: true } },
        _count: { select: { members: true } },
      },
    }),
    prisma.$queryRaw<{ id: string; lessons: number; seconds: number; youtube: boolean; video: string | null }[]>`
      SELECT s."cohortId" AS id, COUNT(l.id)::int AS lessons, COALESCE(SUM(l.duration), 0)::int AS seconds,
        BOOL_AND(COALESCE(l."sourceUrl", l."videoUrl", '') ~* '^https?://([a-z]+[.])?(youtube[.]com|youtu[.]be)/') AS youtube,
        (ARRAY_AGG(l."videoId" ORDER BY s."order", l."order") FILTER (WHERE l."videoId" ~ '^[A-Za-z0-9_-]{11}$'))[1] AS video
      FROM seasons s
      JOIN lessons l ON l."seasonId" = s.id
      JOIN cohorts c ON c.id = s."cohortId"
      WHERE c."isPublished" AND c.visibility = 'PUBLIC'
      GROUP BY s."cohortId"`,
    prisma.$queryRaw<{ id: string; faces: string[] }[]>`
      SELECT id, ARRAY_AGG(image ORDER BY place) AS faces
      FROM (
        SELECT m."cohortId" AS id, u.image, ROW_NUMBER() OVER (PARTITION BY m."cohortId" ORDER BY m."joinedAt", u.id) AS place
        FROM cohort_members m
        JOIN users u ON u.id = m."userId"
        JOIN cohorts c ON c.id = m."cohortId"
        WHERE c."isPublished" AND c.visibility = 'PUBLIC' AND u.image ~ '^(https?://|/)' AND u.image NOT LIKE 'https://avatar.vercel.sh/%'
      ) crowd
      WHERE place <= 3
      GROUP BY id`,
    // Openings of lessons first, because they make sense on their own. One per cohort, then round again.
    prisma.$queryRaw<ExploreBite[]>`
      WITH recent AS (
        SELECT id, title, COALESCE("publishedAt", "createdAt") AS published
        FROM cohorts
        WHERE "isPublished" AND visibility = 'PUBLIC'
        ORDER BY published DESC, id
        LIMIT ${BITES}
      ), pieces AS (
        SELECT r.id AS "cohortId", r.title AS cohort, r.published, piece->>'title' AS title, l."videoId" AS video,
          CASE WHEN jsonb_typeof(piece->'startSeconds') = 'number' THEN (piece->>'startSeconds')::float END AS "start",
          CASE WHEN jsonb_typeof(piece->'endSeconds') = 'number' THEN (piece->>'endSeconds')::float END AS "end",
          DENSE_RANK() OVER (PARTITION BY r.id ORDER BY s."order", s.id)::int AS season,
          DENSE_RANK() OVER (PARTITION BY s.id ORDER BY l."order", l.id)::int AS lesson,
          n::int AS chunk, (COUNT(*) OVER (PARTITION BY l.id))::int AS chunks,
          ROW_NUMBER() OVER (PARTITION BY r.id ORDER BY n, s."order", l."order") AS place
        FROM recent r
        JOIN seasons s ON s."cohortId" = r.id
        JOIN lessons l ON l."seasonId" = s.id
        CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l.chunks) = 'array' THEN l.chunks ELSE '[]'::jsonb END) WITH ORDINALITY AS c(piece, n)
        WHERE l."isPublished" AND l."videoId" ~ '^[A-Za-z0-9_-]{11}$'
      )
      SELECT "cohortId", cohort, title, video, "start", "end", season, lesson, chunk, chunks
      FROM pieces
      WHERE title <> '' AND "end" - "start" BETWEEN 20 AND 600
      ORDER BY place, published DESC, "cohortId"
      LIMIT ${BITES}`,
  ]);
  const lengthById = new Map(lengths.map((row) => [row.id, row]));
  const facesById = new Map(crowds.map((row) => [row.id, row.faces]));

  return {
    bites,
    cohorts: rows.map((row) => {
      const length = lengthById.get(row.id);
      return {
        id: row.id,
        title: row.title,
        subtitle: row.subtitle,
        blurb: row.description?.slice(0, BLURB_LENGTH) ?? null,
        cover: row.coverImage,
        difficulty: row.difficulty,
        primaryTopic: row.primaryTopic,
        categories: row.categories,
        tags: row.tags.slice(0, 8),
        creator: row.creator?.name ? { name: row.creator.name, image: row.creator.image } : null,
        learners: row._count.members,
        faces: facesById.get(row.id) ?? [],
        youtube: length?.youtube ?? false,
        video: length?.video ?? null,
        lessons: length?.lessons ?? 0,
        minutes: length?.seconds ? Math.max(1, Math.round(length.seconds / 60)) : null,
        publishedAt: (row.publishedAt ?? row.createdAt).toISOString(),
      };
    }),
  };
}

/** Shared across requests and instances. Publishing clears it; learner counts refresh every five minutes. */
export const getExploreCatalog = unstable_cache(loadExploreCatalog, ['explore-catalog', 'v5'], {
  revalidate: 300,
  tags: [EXPLORE_CATALOG_TAG],
});
