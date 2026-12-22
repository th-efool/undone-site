'use client';

import { useMemo } from 'react';
import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';

import { apiUrl } from '@/src/shared/api/apiUrl';

import { LessonStatus, type Cohort, type Lesson, type Season } from '../models';

export interface CohortProgress {
  /** First unfinished lesson in curriculum order. Undefined once everything is done. */
  next?: { lesson: Lesson; season: Season; chunkId: string };
  /** Completed lessons as a percentage. Undefined when saved progress could not be fully confirmed. */
  percent?: number;
  statusOf(lesson: Lesson): LessonStatus;
  /** Moments finished before the learner's next moment of this lesson. */
  momentsDone(lesson: Lesson): number;
}

export interface Unfinished {
  /** Lesson id -> its unfinished chunk ids. Empty when the lesson is unfinished but its position is unknown. */
  chunks: Record<string, string[]>;
  /** False when some lessons could not be delivered, so a missing lesson does not prove completion. */
  exact: boolean;
}

interface FeedPage {
  items: Array<{ lessonId: string; chunkId: string }>;
  hasMore: boolean;
  delivery?: unknown;
}

async function fetchFeed(cohort: string, options: Record<string, unknown>): Promise<FeedPage> {
  const res = await fetch(apiUrl('/api/feed'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ cohort, limit: 20, ...options }),
  });
  if (!res.ok) throw new Error(`Progress unavailable (${res.status})`);
  return res.json();
}

/** Moments the mapper invents for lessons without retained ones are never tracked by the player. */
const isTracked = (lesson: Lesson) =>
  Boolean(lesson.chunks?.length) && !lesson.chunks!.some((chunk) => String(chunk.id).startsWith(`chunk-${lesson.id}-`));

/**
 * The feed is the only read of saved progress: it serves the moments that are not completed.
 * One request covers most cohorts. In longer ones, excluding every lesson already seen
 * makes each further page return new lessons.
 */
export async function fetchUnfinished(cohort: Cohort): Promise<Unfinished> {
  const lessons = cohort.questline.seasons.flatMap((season) => season.lessons);
  const chunks: Record<string, string[]> = {};
  const excludeChunkIds: string[] = [];
  let page = await fetchFeed(cohort.id, {});
  const isPaged = page.hasMore;

  for (;;) {
    const seenBefore = Object.keys(chunks).length;
    for (const { lessonId, chunkId } of page.items) (chunks[lessonId] ??= []).push(chunkId);
    if (!page.hasMore || Object.keys(chunks).length === seenBefore) break;

    excludeChunkIds.length = 0;
    for (const lesson of lessons) {
      if (chunks[lesson.id]) excludeChunkIds.push(...(lesson.chunks ?? []).map((chunk) => String(chunk.id)));
    }
    page = await fetchFeed(cohort.id, { excludeChunkIds });
  }

  if (isPaged) {
    // A page may hold only some moments of a lesson, so ask for the one that matters.
    const next = lessons.find((lesson) => chunks[lesson.id]);
    for (const id of Object.keys(chunks)) chunks[id] = [];
    if (next) chunks[next.id] = (await fetchFeed(cohort.id, { lesson: next.id })).items.map((item) => item.chunkId);
  }

  // An empty feed means "all done" or "not deliverable" (e.g. unpublished). Asking for one moment tells them apart.
  const probe = lessons.find(isTracked)?.chunks?.[0];
  const isKnown =
    Object.keys(chunks).length > 0 ||
    (probe !== undefined &&
      (await fetchFeed(cohort.id, { chunk: String(probe.id), limit: 1 }).then(
        () => true,
        () => false,
      )));
  return { chunks, exact: isKnown && !page.hasMore && !page.delivery };
}

export function buildProgress(cohort: Cohort, { chunks, exact }: Unfinished): CohortProgress {
  const lessons = cohort.questline.seasons.flatMap((season) => season.lessons.map((lesson) => ({ lesson, season })));
  const first = lessons.find(({ lesson }) => chunks[lesson.id]);
  const isDone = (lesson: Lesson) => exact && isTracked(lesson) && !chunks[lesson.id];
  const momentsDone = (lesson: Lesson) =>
    isDone(lesson)
      ? lesson.totalChunks
      : Math.max(0, (lesson.chunks ?? []).findIndex((chunk) => chunks[lesson.id]?.includes(String(chunk.id))));
  const completed = lessons.filter(({ lesson }) => isDone(lesson)).length;

  return {
    next: first && {
      ...first,
      chunkId: String(first.lesson.chunks?.[momentsDone(first.lesson)]?.id ?? chunks[first.lesson.id][0]),
    },
    percent: exact && lessons.length > 0 ? Math.round((completed / lessons.length) * 100) : undefined,
    momentsDone,
    statusOf(lesson) {
      if (lesson.status === LessonStatus.Locked) return LessonStatus.Locked;
      if (isDone(lesson)) return LessonStatus.Completed;
      return lesson.id === first?.lesson.id || momentsDone(lesson) > 0 ? LessonStatus.InStream : LessonStatus.Ready;
    },
  };
}

export function useCohortProgress(cohort: Cohort, enabled: boolean) {
  const { data: session } = useSession();
  const { data, isLoading } = useQuery({
    queryKey: ['cohort-progress', cohort.id, session?.user?.id],
    queryFn: () => fetchUnfinished(cohort),
    enabled,
    staleTime: 0, // learners usually come back here right after finishing a moment
    refetchOnWindowFocus: false,
  });
  const progress = useMemo(() => (enabled && data ? buildProgress(cohort, data) : undefined), [cohort, data, enabled]);
  return { progress, isLoading };
}
