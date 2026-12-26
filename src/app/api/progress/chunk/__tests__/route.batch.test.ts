import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));

const f = vi.hoisted(() => {
  class ProgressStorageError extends Error {
    constructor(message = 'Progress storage is unavailable') {
      super(message);
      this.name = 'ProgressStorageError';
    }
  }

  return {
    auth: vi.fn(),
    findPieces: vi.fn(),
    recordProgress: vi.fn(),
    recordProgressBatch: vi.fn(),
    ProgressStorageError,
    timeLeft: vi.fn(),
    recordLearning: vi.fn(),
  };
});

const ProgressStorageError = f.ProgressStorageError;

vi.mock('@/src/server/infrastructure/auth/auth.config', () => ({
  auth: () => f.auth(),
}));

vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({
  prisma: {
    $queryRaw: (...args: unknown[]) => f.findPieces(...args),
  },
}));

vi.mock('@/src/modules/cohort/server/progress/chunkProgress.service', () => ({
  ProgressStorageError: f.ProgressStorageError,
  ChunkProgressService: {
    computeStatus: (_was: unknown, _at: number, _total: number, force?: string) => force ?? 'IN_PROGRESS',
    timeLeft: (...args: unknown[]) => f.timeLeft(...args),
    recordProgress: (...args: unknown[]) => f.recordProgress(...args),
    recordProgressBatch: (...args: unknown[]) => f.recordProgressBatch(...args),
  },
}));

vi.mock('@/src/modules/social/server/activity', () => ({ recordLearning: (...args: unknown[]) => f.recordLearning(...args) }));
vi.mock('@/src/modules/social/server/session', () => ({ timeZoneOf: async () => 'Asia/Kolkata' }));

import { POST } from '../route';

const piece = (chunkId: string) => ({ cohortId: 'co1', lessonId: 'l1', chunkId });

const makeRequest = (body: unknown) =>
  new Request('http://localhost:3000/api/progress/chunk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('POST /api/progress/chunk', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    f.auth.mockResolvedValue({ user: { id: 'user-1' } });
    f.timeLeft.mockResolvedValue({ sec: 3600, total: 3600 });
  });

  describe('unauthorized and invalid requests', () => {
    it('returns 401 when user is not authenticated', async () => {
      f.auth.mockResolvedValueOnce(null);
      const res = await POST(makeRequest({ chunkId: 'c1', lessonId: 'l1', cohortId: 'co1' }));
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error).toBe('Unauthorized');
    });

    it('returns 400 when neither chunkId nor batch/updates are provided', async () => {
      const res = await POST(makeRequest({}));
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBe('Missing required chunk identifiers');
    });
  });

  describe('backwards compatibility for single chunk update', () => {
    it('returns 400 if chunkId, lessonId, or cohortId is empty string', async () => {
      const res = await POST(makeRequest({ chunkId: '', lessonId: 'l1', cohortId: 'co1' }));
      expect(res.status).toBe(400);
    });

    it('returns 404 if chunk does not exist on lesson', async () => {
      f.findPieces.mockResolvedValue([]);

      const res = await POST(
        makeRequest({ chunkId: 'c1', lessonId: 'l1', cohortId: 'co1', watchedSeconds: 10, totalSeconds: 100 })
      );
      expect(res.status).toBe(404);
      expect(f.recordProgress).not.toHaveBeenCalled();
    });

    it('calls ChunkProgressService.recordProgress and returns progress object on success', async () => {
      f.findPieces.mockResolvedValue([piece('c1')]);
      f.recordProgress.mockResolvedValue({ firstTime: false, progress: {
        chunkId: 'c1',
        status: 'IN_PROGRESS',
        watchedSeconds: 10,
      } });

      const res = await POST(
        makeRequest({ chunkId: 'c1', lessonId: 'l1', cohortId: 'co1', watchedSeconds: 10, totalSeconds: 100 })
      );
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.progress.chunkId).toBe('c1');
      expect(f.recordProgress).toHaveBeenCalledWith({
        userId: 'user-1',
        chunkId: 'c1',
        lessonId: 'l1',
        cohortId: 'co1',
        watchedSeconds: 10,
        totalSeconds: 100,
        forceStatus: undefined,
      });
    });
  });

  describe('today’s light', () => {
    const finish = () => POST(makeRequest({ chunkId: 'c1', lessonId: 'l1', cohortId: 'co1', watchedSeconds: 9000, totalSeconds: 9000 }));
    beforeEach(() => {
      f.findPieces.mockResolvedValue([piece('c1')]);
      f.recordProgress.mockResolvedValue({ firstTime: true, progress: { chunkId: 'c1', status: 'COMPLETED' } });
    });

    it('counts a piece for half an hour at most', async () => {
      f.recordLearning.mockResolvedValue(null);
      await finish();
      expect(f.recordLearning).toHaveBeenCalledWith(expect.objectContaining({ pieces: 1, seconds: 1800 }));
    });

    it('keeps the progress when today cannot be counted', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      f.recordLearning.mockRejectedValue(new Error('social tables missing'));
      const response = await finish();
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ success: true, day: null });
    });

    it('says what ended, next to the day', async () => {
      f.recordLearning.mockResolvedValue({ justDone: false, streak: 2, left: 1, message: null, ended: { seasonId: 's1', cohort: true } });
      expect(await (await finish()).json()).toMatchObject({ day: { justDone: false, streak: 2, left: 1, message: null }, ended: { seasonId: 's1', cohort: true } });
    });

    it('stores what was really seen, within bounds, and never refuses a finish over it', async () => {
      const send = (seen: object) => POST(makeRequest({ chunkId: 'c1', lessonId: 'l1', cohortId: 'co1', watchedSeconds: 100, totalSeconds: 100, forceStatus: 'COMPLETED', ...seen }));
      await send({ sec: 4000, pos: 120.4, back: 99, backAt: 31.6, tap: true });
      expect(f.recordProgress).toHaveBeenLastCalledWith(expect.objectContaining({ watchedSeconds: 100, sec: 300, pos: 100, back: 20, backAt: 32, tap: true }));
      expect((await send({ sec: 'many', pos: null })).status).toBe(200);
      expect(f.recordProgress.mock.lastCall![0]).not.toHaveProperty('sec');
    });

    it('answers a guest without keeping it, so nobody else misses the piece', async () => {
      f.auth.mockResolvedValue({ user: { id: 'guest', email: 'guest@undone.com' } });
      const response = await POST(makeRequest({ chunkId: 'c1', lessonId: 'l1', cohortId: 'co1', watchedSeconds: 100, totalSeconds: 100, forceStatus: 'COMPLETED' }));
      expect(await response.json()).toMatchObject({ success: true, progress: { chunkId: 'c1', status: 'COMPLETED' }, day: null });
      await POST(makeRequest({ batch: [{ chunkId: 'c1', lessonId: 'l1', cohortId: 'co1', watchedSeconds: 100, totalSeconds: 100 }] }));
      expect(f.recordProgress).not.toHaveBeenCalled();
      expect(f.recordProgressBatch).not.toHaveBeenCalled();
      expect(f.recordLearning).not.toHaveBeenCalled();
    });

    it('counts no more time than has passed', async () => {
      f.timeLeft.mockResolvedValue({ sec: 40, total: 70 });
      f.recordLearning.mockResolvedValue(null);
      await POST(makeRequest({ chunkId: 'c1', lessonId: 'l1', cohortId: 'co1', watchedSeconds: 100, totalSeconds: 100, forceStatus: 'COMPLETED', sec: 100 }));
      expect(f.recordProgress).toHaveBeenLastCalledWith(expect.objectContaining({ sec: 40, forceStatus: 'COMPLETED' }));
      expect(f.recordLearning).toHaveBeenCalledWith(expect.objectContaining({ pieces: 1, seconds: 70 }));
    });
  });

  describe('batch chunk update support', () => {
    it('returns 400 if any batch item has missing chunkId, lessonId, or cohortId', async () => {
      const res = await POST(
        makeRequest({
          batch: [
            { chunkId: 'c1', lessonId: 'l1', cohortId: 'co1' },
            { chunkId: '', lessonId: 'l1', cohortId: 'co1' },
          ],
        })
      );
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBe('Missing required chunk identifiers in batch');
    });

    it('supports updates field as alias for batch', async () => {
      f.findPieces.mockResolvedValue([piece('c1')]);
      f.recordProgressBatch.mockResolvedValue({
        count: 1,
        completedIds: [],
        firstTimeIds: [],
      });

      const res = await POST(
        makeRequest({
          updates: [
            { chunkId: 'c1', lessonId: 'l1', cohortId: 'co1', watchedSeconds: 15, totalSeconds: 100 },
          ],
        })
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json).toEqual({
        success: true,
        count: 1,
        completed: [],
        day: null,
      });
      expect(f.recordLearning).not.toHaveBeenCalled();
      expect(f.recordProgressBatch).toHaveBeenCalledWith([
        {
          userId: 'user-1',
          chunkId: 'c1',
          lessonId: 'l1',
          cohortId: 'co1',
          watchedSeconds: 15,
          totalSeconds: 100,
          forceStatus: undefined,
        },
      ]);
    });

    it('rejects batch with 404 and performs no writes if any item is inaccessible or nonexistent', async () => {
      // Only c1 of l1 in co1 is known.
      // c2 is not in lesson chunks, and l2 is in an inaccessible cohort
      f.findPieces.mockResolvedValue([piece('c1')]);

      const res = await POST(
        makeRequest({
          batch: [
            { chunkId: 'c1', lessonId: 'l1', cohortId: 'co1', watchedSeconds: 90, totalSeconds: 100 },
            { chunkId: 'c2-not-in-lesson', lessonId: 'l1', cohortId: 'co1', watchedSeconds: 50, totalSeconds: 100 },
            { chunkId: 'c3', lessonId: 'l2-unauthorized', cohortId: 'co2', watchedSeconds: 50, totalSeconds: 100 },
          ],
        })
      );

      expect(res.status).toBe(404);
      const json = await res.json();
      expect(json.error).toContain('Chunk not found or inaccessible');
      expect(f.recordProgressBatch).not.toHaveBeenCalled();
    });

    it('persists all items when all batch items are accessible and valid', async () => {
      f.findPieces.mockResolvedValue([piece('c1'), piece('c2')]);
      f.recordProgressBatch.mockResolvedValue({
        count: 2,
        completedIds: ['c1'],
        firstTimeIds: ['c1'],
      });

      const day = { justLit: true, streak: 4, left: 0, message: 'Your light is on. Day 4.' };
      f.recordLearning.mockResolvedValue(day);

      const res = await POST(
        makeRequest({
          batch: [
            { chunkId: 'c1', lessonId: 'l1', cohortId: 'co1', watchedSeconds: 90, totalSeconds: 100 },
            { chunkId: 'c2', lessonId: 'l1', cohortId: 'co1', watchedSeconds: 50, totalSeconds: 100 },
          ],
        })
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json).toEqual({
        success: true,
        count: 2,
        completed: ['c1'],
        day,
      });
      // Only the piece finished for the first time counts towards today.
      expect(f.recordLearning).toHaveBeenCalledExactlyOnceWith({ userId: 'user-1', timeZone: 'Asia/Kolkata', cohortId: 'co1', chunkIds: ['c1'], pieces: 1, seconds: 100 });
      expect(f.recordProgressBatch).toHaveBeenCalledWith([
        {
          userId: 'user-1',
          chunkId: 'c1',
          lessonId: 'l1',
          cohortId: 'co1',
          watchedSeconds: 90,
          totalSeconds: 100,
          forceStatus: undefined,
        },
        {
          userId: 'user-1',
          chunkId: 'c2',
          lessonId: 'l1',
          cohortId: 'co1',
          watchedSeconds: 50,
          totalSeconds: 100,
          forceStatus: undefined,
        },
      ]);
    });

    it('returns 400 when batch exceeds 200 items', async () => {
      const largeBatch = Array.from({ length: 201 }, (_, i) => ({
        chunkId: `c${i}`,
        lessonId: 'l1',
        cohortId: 'co1',
        watchedSeconds: 10,
        totalSeconds: 100,
      }));

      const res = await POST(makeRequest({ batch: largeBatch }));
      expect(res.status).toBe(400);
      expect(f.recordProgressBatch).not.toHaveBeenCalled();
    });

    it('returns 503 with Cache-Control: no-store when ProgressStorageError is thrown', async () => {
      f.findPieces.mockResolvedValue([piece('c1')]);
      f.recordProgress.mockRejectedValue(new ProgressStorageError('DB down'));

      const res = await POST(
        makeRequest({ chunkId: 'c1', lessonId: 'l1', cohortId: 'co1', watchedSeconds: 10, totalSeconds: 100 })
      );

      expect(res.status).toBe(503);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      const json = await res.json();
      expect(json.error).toBe('Progress could not be saved. Please retry.');
    });

    it('handles empty batch array without error', async () => {
      f.recordProgressBatch.mockResolvedValue({ count: 0, completedIds: [] });

      const res = await POST(makeRequest({ batch: [] }));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json).toEqual({
        success: true,
        count: 0,
        completed: [],
      });
      expect(f.recordProgressBatch).toHaveBeenCalledWith([]);
    });
  });
});
