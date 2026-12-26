import 'server-only';
import { unstable_cache } from 'next/cache';
import { cache } from 'react';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { cohortSeoSchema, type CohortSeo } from '@/src/modules/cohort-builder/shared/cohort-builder/seo';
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
  const seasons = row.seasons.map(({ title, lessons }) => ({ title, lessons: lessons.filter((lesson) => lesson.isPublished).map(({ title: name, lessonType }) => ({ title: name, lessonType })) }));
  return { row: { ...row, seasons }, page };
}

const load = (id: string) => unstable_cache(async () => {
  const cohort = await loadCohortPage({ id, isPublished: true, visibility: 'PUBLIC' });
  return cohort ? JSON.parse(JSON.stringify(cohort)) as { row: Record<string, unknown>; page: NonNullable<typeof cohort>['page'] } : null; // JSON-safe: Dates become ISO strings
}, ['public-cohort-page', id], { revalidate: PUBLIC_COHORT_REVALIDATE, tags: [cohortTag(id)] })();

/** Deduped per request, cached across requests, NEVER reads cookies/session. */
export const getPublicCohort = cache(async (id: string) => {
  const cohort = await load(id);
  if (!cohort) return null;
  const parsed = cohortSeoSchema.safeParse((cohort.row.creationSettings as { seo?: unknown } | null)?.seo);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the search helpers read a loose row
  return { row: cohort.row as any, page: cohort.page, seo: (parsed.success ? parsed.data : null) as CohortSeo | null };
});

export async function listPublicCohortsForSitemap(limit = 5000) {
  return prisma.cohort.findMany({
    where: { isPublished: true, visibility: 'PUBLIC' },
    select: { id: true, updatedAt: true, publishedAt: true },
    orderBy: { updatedAt: 'desc' }, take: limit,
  });
}
