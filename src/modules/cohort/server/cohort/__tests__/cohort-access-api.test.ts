import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ unstable_cache: (work: unknown) => work }));
vi.mock('@/src/modules/cohort/server/cohort/enrolment.service', () => ({ enrolLearner: f.join, refreshLearners: vi.fn() }));
vi.mock('@/src/modules/social/server/actions', () => ({ friendsAround: async () => [] }));
const f = vi.hoisted(() => ({ auth: vi.fn(), getUser: vi.fn(), cohort: vi.fn(), lesson: vi.fn(),
  join: vi.fn(), progress: vi.fn(), updateOne: vi.fn() }));
vi.mock('@/src/server/infrastructure/auth/auth.config', () => ({ auth: f.auth }));
vi.mock('@/src/server/infrastructure/auth/getUser', () => ({ getUser: f.getUser }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: {
  cohort: { findFirst: f.cohort, findUnique: f.cohort }, $queryRaw: f.lesson,
} }));
vi.mock('@/src/server/infrastructure/db/mongodb/client', () => ({
  connectToMongoDB: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/src/server/database/mongo/models/UserCohortConfig', () => ({
  UserCohortConfig: {
    updateOne: (...args: unknown[]) => f.updateOne(...args),
  },
}));
vi.mock('@/src/modules/cohort/server/progress/chunkProgress.service', () => ({ ProgressStorageError: class extends Error {}, ChunkProgressService: { recordProgress: f.progress, timeLeft: async () => ({ sec: 3600, total: 3600 }) } }));
import { POST as join } from '@/src/app/api/cohort/[id]/join/route';
import { POST as progress } from '@/src/app/api/progress/chunk/route';
import { generateMetadata } from '@/src/app/(dashboard)/cohort/[cohortId]/overview/page';
const request = (body: unknown = {}) => new Request('http://localhost/api', { method: 'POST', body: JSON.stringify(body) });
beforeEach(() => {
  vi.resetAllMocks();
  f.auth.mockResolvedValue({ user: { id: 'user' } });
  f.getUser.mockResolvedValue({ id: 'user' });
  f.updateOne.mockReturnValue({ exec: vi.fn().mockResolvedValue({}) });
});

describe('cohort API access boundaries', () => {
  it('asks only for public cohorts when it describes a page, whoever is looking', async () => {
    f.cohort.mockResolvedValue(null);
    const hidden = await generateMetadata({ params: Promise.resolve({ cohortId: 'private' }) });
    expect(hidden.robots).toEqual({ index: false, follow: true });
    expect(hidden.title).toBeUndefined();
    expect(f.cohort).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'private', isPublished: true, visibility: 'PUBLIC' } }));
    expect(f.auth).not.toHaveBeenCalled();
  });
  it('requires authentication before join lookup and denies unknown and private cohorts before membership writes', async () => {
    f.auth.mockResolvedValueOnce(null);
    expect((await join(request(), { params: Promise.resolve({ id: 'private' }) })).status).toBe(401);
    expect(f.cohort).not.toHaveBeenCalled();
    f.cohort.mockResolvedValue(null);
    expect((await join(request(), { params: Promise.resolve({ id: 'private' }) })).status).toBe(404);
    f.cohort.mockResolvedValue({ id: 'private', creatorId: 'owner', isPublished: true, visibility: 'PRIVATE' });
    expect((await join(request(), { params: Promise.resolve({ id: 'private' }) })).status).toBe(403);
    expect(f.join).not.toHaveBeenCalled();
  });
  it('joins an accessible cohort idempotently without exposing an invite bypass', async () => {
    f.cohort.mockResolvedValue({ id: 'public', creatorId: 'owner', isPublished: true, visibility: 'PUBLIC' }); f.join.mockResolvedValue({ role: 'EXPLORER' });
    for (let i = 0; i < 2; i++) expect((await join(request(), { params: Promise.resolve({ id: 'public' }) })).status).toBe(200);
    expect(f.join).toHaveBeenCalledWith('user', 'public', 'EXPLORER');
  });
  it('requires an accessible cohort and an actual chunk belonging to the supplied lesson before progress writes', async () => {
    const body = { cohortId: 'private', lessonId: 'lesson', chunkId: 'chunk', watchedSeconds: 12, totalSeconds: 60 };
    f.lesson.mockResolvedValue([]); expect((await progress(request(body))).status).toBe(404);
    expect(f.progress).not.toHaveBeenCalled();
    f.lesson.mockResolvedValue([{ cohortId: 'private', lessonId: 'lesson', chunkId: 'chunk' }]); f.progress.mockResolvedValue({ firstTime: false, progress: {} });
    expect((await progress(request(body))).status).toBe(200); expect(f.progress).toHaveBeenCalledOnce();
  });
  it('fails closed when authentication fails without reading content or mutating progress', async () => {
    f.auth.mockRejectedValue(new Error('Authentication unavailable'));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await join(request(), { params: Promise.resolve({ id: 'private' }) })).status).toBe(500);
    expect((await progress(request({ cohortId: 'private', lessonId: 'lesson', chunkId: 'chunk' }))).status).toBe(500);
    expect(f.cohort).not.toHaveBeenCalled(); expect(f.lesson).not.toHaveBeenCalled(); expect(f.join).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
