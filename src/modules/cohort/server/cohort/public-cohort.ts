import 'server-only';
import { unstable_cache } from 'next/cache';
import { cache } from 'react';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { toCohortPage } from './page';

export const PUBLIC_COHORT_REVALIDATE = 3600;
export const cohortTag = (id: string) => `cohort:${id}`;

const cohortSelect = {
  id: true, title: true, subtitle: true, description: true, coverImage: true, difficulty: true, categories: true, tags: true,
  learningOutcomes: true, requirements: true, language: true, primaryTopic: true, publishedAt: true, updatedAt: true, creationSettings: true,
  _count: { select: { members: true } },
  creator: { select: { name: true, username: true } },
  seasons: {
    orderBy: { order: 'asc' },
    select: {
      id: true, title: true,
      lessons: {
        orderBy: { order: 'asc' },
        select: { id: true, title: true, duration: true, lessonType: true, videoId: true, videoUrl: true, chunks: true, isPublished: true },
      },
    },
  },
} satisfies Prisma.CohortSelect;

/** One cohort made ready for its page, for whoever `where` lets in. The pieces' texts are dropped here, so neither the browser nor the cache carries them. */
export async function loadCohortPage(where: Prisma.CohortWhereInput) {
  const row = await prisma.cohort.findFirst({ where, select: cohortSelect });
  if (!row) return null;
  const page = toCohortPage(row);
  const { seasons: _pieces, ...rest } = row;
  return { row: rest, page };
}

/** For link previews: the creator's cover, else a video still that exists. The painted covers are portrait and crop badly. */
async function sharePicture([first]: string[]) {
  const video = first?.match(/^https:\/\/i\.ytimg\.com\/vi\/([\w-]{11})\/maxresdefault\.jpg$/)?.[1];
  if (!video) return first ?? null;
  const found = await fetch(first, { method: 'HEAD', signal: AbortSignal.timeout(2000) }).then((response) => response.ok, () => false);
  return found ? first : `https://i.ytimg.com/vi/${video}/hqdefault.jpg`;
}

const load = (id: string) => unstable_cache(async () => {
  const cohort = await loadCohortPage({ id, isPublished: true, visibility: 'PUBLIC' });
  if (!cohort) return null;
  const safe = JSON.parse(JSON.stringify(cohort)) as { row: Record<string, unknown>; page: typeof cohort.page }; // JSON-safe: Dates become ISO strings
  return { ...safe, picture: await sharePicture(cohort.page.pictures) };
}, ['public-cohort-page', id], { revalidate: PUBLIC_COHORT_REVALIDATE, tags: [cohortTag(id)] })();

/** Deduped per request, cached across requests, NEVER reads cookies/session. */
export const getPublicCohort = cache(async (id: string) => {
  const cohort = await load(id);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the search helpers read a loose row
  return cohort && { row: cohort.row as any, page: cohort.page, picture: cohort.picture };
});

export async function listPublicCohortsForSitemap(limit = 5000) {
  return prisma.cohort.findMany({
    // Cohorts with nothing to play are noindex, so they are not listed either.
    where: { isPublished: true, visibility: 'PUBLIC', seasons: { some: { lessons: { some: { isPublished: true } } } } },
    select: { id: true, updatedAt: true, publishedAt: true },
    orderBy: { updatedAt: 'desc' }, take: limit,
  });
}
