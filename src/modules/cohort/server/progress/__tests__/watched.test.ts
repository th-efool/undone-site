import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const f = vi.hoisted(() => ({ find: vi.fn(), update: vi.fn(), bulk: vi.fn(), known: vi.fn() }));
const lean = (value: unknown) => ({ lean: () => ({ exec: async () => value }) });
vi.mock('@/src/server/infrastructure/db/mongodb/client', () => ({ connectToMongoDB: async () => {} }));
vi.mock('@/src/server/database/mongo/models/UserChunkProgress', () => ({ UserChunkProgress: { findOne: f.find, find: f.find, findOneAndUpdate: f.update, bulkWrite: f.bulk, aggregate: () => ({ exec: async () => [] }) } }));
vi.mock('../pieces', async (original) => ({ ...await original<typeof import('../pieces')>(), findPieces: f.known }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: {} }));

import { ChunkProgressService } from '../chunkProgress.service';
import { leftSchema } from '../watched';

const duplicate = Object.assign(new Error('E11000'), { code: 11000 });
const piece = { userId: 'maya', chunkId: 'c', lessonId: 'l', cohortId: 'co' };
const finish = (more = {}) => ChunkProgressService.recordProgress({ ...piece, watchedSeconds: 100, totalSeconds: 100, forceStatus: 'COMPLETED', ...more });

beforeEach(() => {
  vi.resetAllMocks();
  process.env.MONGODB_URI = 'mongodb://nowhere';
  f.find.mockReturnValue(lean(null));
});

describe('a first finish', () => {
  it('matches only a row that was never finished, and keeps the honest numbers beside the length', async () => {
    f.update.mockResolvedValue({ status: 'COMPLETED' });
    expect((await finish({ sec: 42, pos: 90, back: 2, backAt: 30, tap: true })).firstTime).toBe(true);
    const [filter, update, options] = f.update.mock.calls[0];
    expect(filter).toEqual({ userId: 'maya', chunkId: 'c', completedAt: null, status: { $ne: 'COMPLETED' } });
    expect(update.$set).toMatchObject({ watchedSeconds: 100, completedAt: expect.any(Date), tap: true, backAt: 30 });
    expect(update.$max).toEqual({ sec: 42, pos: 90, back: 2 });
    expect(options.upsert).toBe(true);
  });

  it('is not the first when the same piece was finished in the same moment', async () => {
    f.update.mockRejectedValueOnce(duplicate).mockResolvedValueOnce(null).mockResolvedValueOnce({ status: 'COMPLETED' });
    expect((await finish({ tap: true })).firstTime).toBe(false);
    const last = f.update.mock.lastCall![1].$set;
    expect(last).not.toHaveProperty('completedAt');
    expect(last).not.toHaveProperty('tap');
  });

  it('is still the first when the row that got in between was only half-watched', async () => {
    f.update.mockRejectedValueOnce(duplicate).mockResolvedValueOnce({ status: 'COMPLETED' });
    expect((await finish()).firstTime).toBe(true);
  });

  it('leaves the date of an earlier finish alone', async () => {
    f.find.mockReturnValue(lean({ status: 'NOT_STARTED', completedAt: new Date(0) }));
    f.update.mockResolvedValue({ status: 'COMPLETED' });
    expect((await finish()).firstTime).toBe(false);
    expect(f.update).toHaveBeenCalledTimes(1);
    expect(f.update.mock.calls[0][1].$set).not.toHaveProperty('completedAt');
  });

  it('is told apart in a batch too', async () => {
    f.bulk.mockRejectedValueOnce(Object.assign(new Error('bulk'), { writeErrors: [{ index: 1, code: 11000 }] }))
      .mockRejectedValueOnce(Object.assign(new Error('bulk'), { writeErrors: [{ index: 0, code: 11000 }] }));
    f.find.mockReturnValue(lean([]));
    const both = ['a', 'b'].map((chunkId) => ({ ...piece, chunkId, watchedSeconds: 100, totalSeconds: 100 }));
    expect(await ChunkProgressService.recordProgressBatch(both)).toMatchObject({ firstTimeIds: ['a'] });
  });
});

describe('pieces left before the end', () => {
  const left = (chunkId: string, sec: number, total = 100) => ({ chunkId, lessonId: 'l', cohortId: 'co', total, sec, pos: sec, back: 0 });

  it('are half-watched or swiped away, never less than finished, and only where the learner may be', async () => {
    f.known.mockResolvedValue(new Set(['co:l:half', 'co:l:swiped', 'co:l:short']));
    await ChunkProgressService.recordLeft('maya', [left('half', 40), left('swiped', 5), left('short', 5, 20), left('foreign', 50)]);
    const writes = f.bulk.mock.calls[0][0].map((write: { updateOne: { filter: object; update: { $set: { status: string } } } }) => write.updateOne);
    expect(writes.map((write: { filter: { chunkId: string }; update: { $set: { status: string } } }) => [write.filter.chunkId, write.update.$set.status]))
      .toEqual([['half', 'IN_PROGRESS'], ['swiped', 'SKIPPED'], ['short', 'IN_PROGRESS']]);
    expect(writes[0].filter.status).toEqual({ $nin: ['COMPLETED'] });
    expect(writes[1].filter.status).toEqual({ $nin: ['COMPLETED', 'IN_PROGRESS'] });
    expect(writes[0].update.$set).not.toHaveProperty('watchedSeconds');
  });

  it('take no harm from a piece that is finished already', async () => {
    f.known.mockResolvedValue(new Set(['co:l:half']));
    f.bulk.mockRejectedValue(Object.assign(new Error('bulk'), { writeErrors: [{ index: 0, code: 11000 }] }));
    await expect(ChunkProgressService.recordLeft('maya', [left('half', 40)])).resolves.toBeUndefined();
  });

  it('are clamped, and dropped when they make no sense', () => {
    expect(leftSchema.parse([{ ...left('c', 999), pos: 500, back: 40, backAt: -3 }])).toEqual([{ chunkId: 'c', lessonId: 'l', cohortId: 'co', total: 100, sec: 300, pos: 100, back: 20, backAt: 0 }]);
    for (const wrong of ['x', [left('c', 2)], [{ chunkId: 'c' }], Array.from({ length: 21 }, () => left('c', 9))]) expect(leftSchema.parse(wrong)).toBeUndefined();
  });
});
