import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { Prisma } from '@/generated/prisma/client';
import { accessibleCohortWhere } from '@/src/modules/cohort/server/cohort/cohortAccessPolicy';
import {
  deliveryFeedChunks,
  type DeliveryRejection,
} from '@/src/modules/cohort-builder/server/cohort-creation/delivery-feed';
import type { FeedChunkInput } from '@/src/modules/feed-home/shared/feed/feedEngine.types';
import crypto from 'crypto';
import { FEED_CATALOG_TTL_MS, getFeedCatalogCache, getFeedSeasonCache } from '@/src/server/infrastructure/cache/feedServerCache';

/** Test hook: clears the in-process catalog cache. */
export function resetFeedCatalogCache(): void {
  getFeedCatalogCache().clear();
  getFeedSeasonCache().clear();
}

export interface FeedCatalogQueryOptions {
  userId?: string | null;
  cohortId?: string | null;
  lessonId?: string | null;
}

export interface FeedCatalogResult {
  chunks: FeedChunkInput[];
  rejected: DeliveryRejection[];
  totalLessons: number;
  vectorCacheKey: string;
}

export async function loadAuthorizedFeedCatalog(
  options: FeedCatalogQueryOptions
): Promise<FeedCatalogResult> {
  const { userId, cohortId, lessonId } = options;

  const authorizedWhere: Prisma.LessonWhereInput = {
    isPublished: true,
    chunks: { not: Prisma.AnyNull },
    ...(lessonId ? { id: lessonId } : {}),
    season: {
      ...(cohortId ? { cohortId } : {}),
      cohort: {
        is: {
          AND: [
            { isPublished: true },
            userId ? accessibleCohortWhere(userId) : { isPublished: true, visibility: 'PUBLIC' },
          ],
        },
      },
    },
  };

  const lessonSelect = {
    id: true,
    title: true,
    thumbnailUrl: true,
    videoId: true,
    lessonType: true,
    order: true,
    seasonId: true,
    chunks: true,
    season: {
      select: {
        order: true,
        title: true,
        cohortId: true,
        _count: {
          select: {
            lessons: {
              where: { isPublished: true },
            },
          },
        },
        cohort: {
          select: {
            title: true,
            coverImage: true,
            creator: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    },
  } as const;

  // Cheap fingerprint (a few bytes on the wire): lesson edits, publish/unpublish and access
  // changes move the count or latest updatedAt, so the heavy chunk read reruns only then.
  const fingerprint = await prisma.lesson.aggregate({
    where: authorizedWhere,
    _count: { _all: true },
    _max: { updatedAt: true },
  });
  const scopeKey = [userId ?? 'anon', cohortId ?? '', lessonId ?? ''].join('|');
  const fingerprintKey = `${fingerprint._count._all}|${fingerprint._max.updatedAt?.getTime() ?? 0}`;
  const cache = getFeedCatalogCache();
  const cached = cache.get(scopeKey);
  if (cached && cached.fingerprint === fingerprintKey) {
    return cached.result as FeedCatalogResult;
  }

  type FeedLesson = Parameters<typeof deliveryFeedChunks>[0][number];

  // The texts are the same for everybody, so they are read once per season and not once per person. Which seasons somebody
  // gets comes from this query and its access rule every time; the shared copies only spare reading the same bytes again.
  // One lesson on its own is small and only part of its season, so it stays out of this.
  const seasons = getFeedSeasonCache();
  const versions = lessonId ? [] : await prisma.lesson.groupBy({
    by: ['seasonId'],
    where: authorizedWhere,
    _count: { _all: true },
    _max: { updatedAt: true },
  });
  const versionOf = new Map(versions.map((row) => [row.seasonId, `${row._count._all}|${row._max.updatedAt?.getTime() ?? 0}`]));
  const allLessons: FeedLesson[] = [];
  const missing: string[] = [];
  for (const [seasonId, version] of versionOf) {
    const shared = seasons.get(seasonId);
    if (shared?.fingerprint === version) allLessons.push(...(shared.lessons as FeedLesson[]));
    else missing.push(seasonId);
  }
  const loaded: FeedLesson[] = [];
  let cursor: string | undefined;
  const seenCursors = new Set<string>();

  while (lessonId || missing.length) {
    const batch = await prisma.lesson.findMany({
      where: lessonId ? authorizedWhere : { ...authorizedWhere, seasonId: { in: missing } },
      select: lessonSelect,
      orderBy: { id: 'asc' },
      take: 100,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });

    if (!batch.length) break;

    loaded.push(...batch);

    if (batch.length < 100) break;

    const nextCursor = batch[batch.length - 1].id;
    if (seenCursors.has(nextCursor)) {
      throw new Error('Catalog cursor loop detected');
    }
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }

  allLessons.push(...loaded);
  allLessons.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const rejected: DeliveryRejection[] = [];
  const chunks = deliveryFeedChunks(allLessons, (failure) => rejected.push(failure));

  const sortedChunkIds = chunks.map((c) => c.chunkId).sort();
  const sha = crypto.createHash('sha256').update(sortedChunkIds.join(',')).digest('hex');
  const vectorCacheKey = `v2:${sha}`;

  const result: FeedCatalogResult = {
    chunks,
    rejected,
    totalLessons: allLessons.length,
    vectorCacheKey,
  };
  const damaged = new Set(rejected.map((failure) => failure.lessonId));
  for (const seasonId of missing) {
    const lessons = loaded.filter((lesson) => lesson.seasonId === seasonId);
    if (lessons.some((lesson) => damaged.has(lesson.id))) continue;
    seasons.set(seasonId, { fingerprint: versionOf.get(seasonId)!, lessons }, FEED_CATALOG_TTL_MS);
  }
  // Never cache a result that had unavailable deliveries: the route turns those into a 503
  // and they may recover on the next request.
  if (!rejected.length) {
    cache.set(scopeKey, { fingerprint: fingerprintKey, result }, FEED_CATALOG_TTL_MS);
  }
  return result;
}
