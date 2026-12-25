import { describe, it, expect, vi, beforeEach } from 'vitest';
import { loadAuthorizedFeedCatalog, resetFeedCatalogCache } from '../feedCatalog';
import { invalidateFeedCatalogCache } from '@/src/server/infrastructure/cache/feedServerCache';

const f = vi.hoisted(() => ({
  lessonFindMany: vi.fn(),
  lessonAggregate: vi.fn(),
  lessonGroupBy: vi.fn(),
}));

vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({
  prisma: {
    lesson: {
      findMany: (...args: unknown[]) => f.lessonFindMany(...args),
      aggregate: (...args: unknown[]) => f.lessonAggregate(...args),
      groupBy: (...args: unknown[]) => f.lessonGroupBy(...args),
    },
  },
}));

vi.mock('@/src/modules/cohort/server/cohort/cohortAccessPolicy', () => ({
  accessibleCohortWhere: (userId: string) => ({ id: `accessible-to-${userId}` }),
}));

const season = (seasonId: string, day: number) => ({ seasonId, _count: { _all: 1 }, _max: { updatedAt: new Date(Date.UTC(2026, 11, day)) } });

describe('feedCatalog - complete catalog scanning (FH-05)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetFeedCatalogCache();
    f.lessonGroupBy.mockResolvedValue([season('season-1', 1)]);
    f.lessonAggregate.mockResolvedValue({
      _count: { _all: 1 },
      _max: { updatedAt: new Date('2026-12-01T00:00:00Z') },
    });
  });

  it('serves an unchanged catalog from cache and reloads when lessons change', async () => {
    f.lessonFindMany.mockResolvedValue([createMockLesson('c-1', 1)]);

    const first = await loadAuthorizedFeedCatalog({ userId: 'u1' });
    const second = await loadAuthorizedFeedCatalog({ userId: 'u1' });
    expect(second).toBe(first);
    expect(f.lessonFindMany).toHaveBeenCalledTimes(1);
    expect(f.lessonAggregate).toHaveBeenCalledTimes(2);

    // Somebody else with the same season gets the same texts without reading them again.
    const other = await loadAuthorizedFeedCatalog({ userId: 'u2' });
    expect(other.chunks).toEqual(first.chunks);
    expect(f.lessonFindMany).toHaveBeenCalledTimes(1);

    f.lessonGroupBy.mockResolvedValue([season('season-1', 2)]);
    f.lessonAggregate.mockResolvedValue({
      _count: { _all: 1 },
      _max: { updatedAt: new Date('2026-12-02T00:00:00Z') },
    });
    const third = await loadAuthorizedFeedCatalog({ userId: 'u1' });
    expect(third).not.toBe(first);
    expect(f.lessonFindMany).toHaveBeenCalledTimes(2);
  });

  it('gives a shared season only to somebody whose own access check names it', async () => {
    const secret = { ...createMockLesson('secret', 1), seasonId: 'season-private' };
    f.lessonGroupBy.mockImplementation(async ({ where }) => JSON.stringify(where).includes('accessible-to-member')
      ? [season('season-1', 1), season('season-private', 1)] : [season('season-1', 1)]);
    f.lessonFindMany.mockResolvedValue([createMockLesson('open', 1), secret]);
    const member = await loadAuthorizedFeedCatalog({ userId: 'member' });
    const stranger = await loadAuthorizedFeedCatalog({ userId: 'stranger' });
    expect(member.chunks.map((chunk) => chunk.chunkId)).toEqual(['chunk-open', 'chunk-secret']);
    expect(stranger.chunks.map((chunk) => chunk.chunkId)).toEqual(['chunk-open']);
    expect(f.lessonFindMany).toHaveBeenCalledTimes(1);
  });

  it('does not cache catalog results that contain rejected deliveries', async () => {
    f.lessonFindMany.mockResolvedValue([createMockLesson('bad-1', 1, false)]);

    await loadAuthorizedFeedCatalog({ userId: 'u1' });
    await loadAuthorizedFeedCatalog({ userId: 'u1' });

    expect(f.lessonFindMany).toHaveBeenCalledTimes(2);
  });

  it('expires cached catalog entries after the 5-minute TTL', async () => {
    vi.useFakeTimers();
    try {
      f.lessonFindMany.mockResolvedValue([createMockLesson('c-ttl', 1)]);

      await loadAuthorizedFeedCatalog({ userId: 'u1' });
      await loadAuthorizedFeedCatalog({ userId: 'u1' });
      expect(f.lessonFindMany).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(5 * 60 * 1000 + 1);

      await loadAuthorizedFeedCatalog({ userId: 'u1' });
      expect(f.lessonFindMany).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('invalidateFeedCatalogCache clears only the targeted user scope', async () => {
    f.lessonFindMany.mockResolvedValue([createMockLesson('c-inv', 1)]);

    await loadAuthorizedFeedCatalog({ userId: 'u1' });
    await loadAuthorizedFeedCatalog({ userId: 'u2' });
    expect(f.lessonGroupBy).toHaveBeenCalledTimes(2);

    invalidateFeedCatalogCache('u1');

    await loadAuthorizedFeedCatalog({ userId: 'u1' });
    await loadAuthorizedFeedCatalog({ userId: 'u2' });
    expect(f.lessonGroupBy).toHaveBeenCalledTimes(3);
  });

  const createMockLesson = (id: string, lessonOrder: number, valid = true) => ({
    id,
    title: `Lesson ${id}`,
    thumbnailUrl: null,
    videoId: valid ? `vid-${id}` : null,
    lessonType: 'VIDEO',
    order: lessonOrder,
    seasonId: 'season-1',
    chunks: valid
      ? [
          {
            id: `chunk-${id}`,
            title: `Part 1`,
            durationSeconds: 60,
            startSeconds: 0,
            endSeconds: 60,
            order: 1,
          },
        ]
      : [],
    season: {
      order: 1,
      title: 'Season 1',
      cohortId: 'cohort-1',
      cohort: {
        title: 'Cohort 1',
        coverImage: null,
        creator: { name: 'Teacher' },
      },
    },
  });

  it('scans 205 authorized lessons across 100/100/5 batches without silent 100 cap', async () => {
    const batch1 = Array.from({ length: 100 }, (_, i) => createMockLesson(`l-${i + 1}`, i + 1));
    const batch2 = Array.from({ length: 100 }, (_, i) => createMockLesson(`l-${i + 101}`, i + 101));
    const batch3 = Array.from({ length: 5 }, (_, i) => createMockLesson(`l-${i + 201}`, i + 201));

    f.lessonFindMany
      .mockResolvedValueOnce(batch1)
      .mockResolvedValueOnce(batch2)
      .mockResolvedValueOnce(batch3);

    const result = await loadAuthorizedFeedCatalog({ userId: 'u1' });

    expect(f.lessonFindMany).toHaveBeenCalledTimes(3);
    expect(result.totalLessons).toBe(205);
    expect(result.chunks).toHaveLength(205);
    expect(new Set(result.chunks.map((chunk) => chunk.chunkId)).size).toBe(205);

    // Check pagination cursors
    expect(f.lessonFindMany.mock.calls[0][0].cursor).toBeUndefined();
    expect(f.lessonFindMany.mock.calls[1][0].cursor).toEqual({ id: 'l-100' });
    expect(f.lessonFindMany.mock.calls[1][0].skip).toBe(1);
    expect(f.lessonFindMany.mock.calls[2][0].cursor).toEqual({ id: 'l-200' });
    expect(f.lessonFindMany.mock.calls[2][0].skip).toBe(1);
  });

  it('collects lesson 101 even if first 100 lessons have no valid chunks', async () => {
    const invalidBatch = Array.from({ length: 100 }, (_, i) => createMockLesson(`bad-${i + 1}`, i + 1, false));
    const validBatch = [createMockLesson('good-101', 101, true)];

    f.lessonFindMany
      .mockResolvedValueOnce(invalidBatch)
      .mockResolvedValueOnce(validBatch);

    const result = await loadAuthorizedFeedCatalog({ userId: 'u1' });

    expect(f.lessonFindMany).toHaveBeenCalledTimes(2);
    expect(result.totalLessons).toBe(101);
    expect(result.chunks).toHaveLength(1);
    expect(result.chunks[0].chunkId).toBe('chunk-good-101');
    expect(result.rejected).toHaveLength(100);
  });

  it('preserves access policy on every batch query', async () => {
    f.lessonFindMany.mockResolvedValueOnce([createMockLesson('l-1', 1)]);

    await loadAuthorizedFeedCatalog({ userId: 'u-secret', cohortId: 'cohort-1' });

    const query = f.lessonFindMany.mock.calls[0][0];
    expect(query.where.season.cohort.is.AND).toEqual([
      { isPublished: true },
      { id: 'accessible-to-u-secret' },
    ]);
    expect(query.where.season.cohortId).toBe('cohort-1');
  });

  it('produces different vector-cache keys for two different lesson selections', async () => {
    const lessonA = [createMockLesson('l-a', 1)];
    const lessonB = [createMockLesson('l-b', 1)];

    f.lessonFindMany.mockResolvedValueOnce(lessonA);
    const resultA = await loadAuthorizedFeedCatalog({ userId: 'u1' });

    resetFeedCatalogCache();
    f.lessonFindMany.mockResolvedValueOnce(lessonB);
    const resultB = await loadAuthorizedFeedCatalog({ userId: 'u1' });

    expect(resultA.vectorCacheKey).not.toBe(resultB.vectorCacheKey);
    expect(resultA.vectorCacheKey).toMatch(/^v2:[a-f0-9]{64}$/);
    expect(resultB.vectorCacheKey).toMatch(/^v2:[a-f0-9]{64}$/);
  });

  it('fails completely if batch 2 throws an error instead of returning a partial catalog', async () => {
    const batch1 = Array.from({ length: 100 }, (_, i) => createMockLesson(`l-${i + 1}`, i + 1));
    f.lessonFindMany
      .mockResolvedValueOnce(batch1)
      .mockRejectedValueOnce(new Error('Database network timeout on batch 2'));

    await expect(loadAuthorizedFeedCatalog({ userId: 'u1' })).rejects.toThrow(
      'Database network timeout on batch 2'
    );
  });

  it('detects and aborts cursor loops if database returns repeated cursor', async () => {
    const loopBatch = Array.from({ length: 100 }, () => createMockLesson('stuck-id', 1));
    f.lessonFindMany
      .mockResolvedValueOnce(loopBatch)
      .mockResolvedValueOnce(loopBatch);

    await expect(loadAuthorizedFeedCatalog({ userId: 'u1' })).rejects.toThrow(
      'Catalog cursor loop detected'
    );
  });
});
