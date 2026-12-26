import { beforeEach, describe, expect, it, vi } from 'vitest';

const { query, progress, left } = vi.hoisted(() => ({ query: vi.fn(), progress: vi.fn(), left: { ids: [] as string[] } }));
vi.mock('@/src/server/database/mongo/models/UserCohortConfig', () => ({ UserCohortConfig: { find: () => ({ lean: () => ({ exec: async () => left.ids.map((cohortId) => ({ cohortId })) }) }) } }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: { $queryRaw: query } }));
vi.mock('@/src/modules/cohort/server/progress/chunkProgress.service', () => ({ ChunkProgressService: { getUserProgressMap: progress } }));

vi.mock('@/src/modules/cohort/server/cohort/cohortAccessPolicy', () => ({ accessibleCohortWhere: () => ({}) }));

import { loadTrips } from '../suitcase.service';

const piece = (chunkId: string, lessonId: string, day: string, status = 'COMPLETED', cohortId = 'c') =>
  [chunkId, { chunkId, lessonId, cohortId, status, completedAt: new Date(`2026-12-${day}T00:00:00Z`) }] as const;
const lesson = (id: string, chunks: unknown, status: string | null = null) =>
  ({ id, cohortId: 'c', title: 'Algebra', primaryTopic: 'Maths', categories: [], tags: [], chunks, status, savedAt: status ? new Date('2026-12-20T00:00:00Z') : null });

describe('loadTrips', () => {
  beforeEach(() => { query.mockReset(); progress.mockReset(); });

  it('is finished only when every piece of every lesson is, on the day of the last one', async () => {
    query.mockResolvedValue([lesson('l1', [{ id: 'a' }, { id: 'b' }]), lesson('l2', [{ id: 'c' }])]);
    progress.mockResolvedValue(new Map([piece('a', 'l1', '01'), piece('b', 'l1', '03'), piece('c', 'l2', '02')]));
    expect(await loadTrips('u')).toMatchObject([{ cohortId: 'c', done: 2, total: 2, finishedAt: '2026-12-03T00:00:00.000Z' }]);
    progress.mockResolvedValue(new Map([piece('a', 'l1', '01'), piece('b', 'l1', '03', 'IN_PROGRESS'), piece('c', 'l2', '02')]));
    expect(await loadTrips('u')).toMatchObject([{ done: 1, total: 2, finishedAt: null }]);
  });

  it('drops a cohort they left, unless they finished it', async () => {
    left.ids = ['c'];
    query.mockResolvedValue([lesson('l1', [{ id: 'a' }, { id: 'b' }])]);
    progress.mockResolvedValue(new Map([piece('a', 'l1', '01')]));
    expect(await loadTrips('u')).toEqual([]);
    progress.mockResolvedValue(new Map([piece('a', 'l1', '01'), piece('b', 'l1', '02')]));
    expect(await loadTrips('u')).toHaveLength(1);
    left.ids = [];
  });

  it('counts old lessons without pieces by their own record', async () => {
    query.mockResolvedValue([lesson('l1', null, 'COMPLETED')]);
    progress.mockResolvedValue(new Map());
    expect(await loadTrips('u')).toMatchObject([{ done: 1, total: 1, finishedAt: '2026-12-20T00:00:00.000Z' }]);
  });
});
