import { afterEach, describe, expect, it, vi } from 'vitest';

import { LessonStatus, type Cohort } from '../../models';
import { buildProgress, fetchUnfinished } from '../useCohortProgress';

const lesson = (id: string, moments = 2, status = LessonStatus.Ready) => ({
  id,
  status,
  totalChunks: moments,
  chunks: Array.from({ length: moments }, (_, index) => ({ id: `${id}-m${index + 1}` })),
});

const cohort = {
  id: 'c1',
  questline: {
    seasons: [
      { id: 's1', lessons: [lesson('a'), lesson('b', 3)] },
      { id: 's2', lessons: [lesson('c'), lesson('d')] },
    ],
  },
} as unknown as Cohort;

const lessons = cohort.questline.seasons.flatMap((season) => season.lessons);
const items = (...chunkIds: string[]) => chunkIds.map((chunkId) => ({ lessonId: chunkId.split('-')[0], chunkId }));

function mockFeed(...pages: object[]) {
  const fetchMock = vi.fn();
  for (const page of pages) fetchMock.mockResolvedValueOnce({ ok: true, json: async () => page });
  vi.stubGlobal('fetch', fetchMock);
  return (call: number) => JSON.parse(fetchMock.mock.calls[call][1].body);
}

afterEach(() => vi.unstubAllGlobals());

describe('fetchUnfinished', () => {
  it('reads a short cohort in one request', async () => {
    mockFeed({ items: items('b-m2', 'b-m3', 'c-m1'), hasMore: false });

    await expect(fetchUnfinished(cohort)).resolves.toEqual({
      chunks: { b: ['b-m2', 'b-m3'], c: ['c-m1'] },
      exact: true,
    });
  });

  it('pages through a long cohort, then reads the exact position of the next lesson', async () => {
    const body = mockFeed(
      { items: items('b-m3'), hasMore: true },
      { items: items('d-m1'), hasMore: false },
      { items: items('b-m2', 'b-m3'), hasMore: false },
    );

    await expect(fetchUnfinished(cohort)).resolves.toEqual({ chunks: { b: ['b-m2', 'b-m3'], d: [] }, exact: true });
    expect(body(1).excludeChunkIds).toEqual(['b-m1', 'b-m2', 'b-m3']);
    expect(body(2).lesson).toBe('b');
  });

  it('does not call an undeliverable cohort complete', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: async () => ({ items: [], hasMore: false }) })
        .mockResolvedValueOnce({ ok: false, status: 404 }),
    );

    await expect(fetchUnfinished(cohort)).resolves.toEqual({ chunks: {}, exact: false });
  });
});

describe('buildProgress', () => {
  it('finds the next lesson and moment, and marks finished ones', () => {
    const progress = buildProgress(cohort, { chunks: { b: ['b-m2', 'b-m3'], d: ['d-m1', 'd-m2'] }, exact: true });

    expect(progress.next).toMatchObject({ lesson: { id: 'b' }, season: { id: 's1' }, chunkId: 'b-m2' });
    expect(progress.percent).toBe(50);
    expect(progress.momentsDone(lessons[1])).toBe(1);
    expect(lessons.map(progress.statusOf)).toEqual([
      LessonStatus.Completed,
      LessonStatus.InStream,
      LessonStatus.Completed,
      LessonStatus.Ready,
    ]);
  });

  it('reports 100 percent when nothing is left', () => {
    const progress = buildProgress(cohort, { chunks: {}, exact: true });

    expect(progress.next).toBeUndefined();
    expect(progress.percent).toBe(100);
  });

  it('claims no completion when the feed could not be confirmed', () => {
    const progress = buildProgress(cohort, { chunks: {}, exact: false });

    expect(progress.percent).toBeUndefined();
    expect(progress.statusOf(lessons[0])).toBe(LessonStatus.Ready);
  });
});
