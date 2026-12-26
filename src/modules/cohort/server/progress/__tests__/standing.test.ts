import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { openDatabase } from '@/src/modules/messaging/server/chat/__tests__/database';
import { accessibleCohortWhere } from '../../cohort/cohortAccessPolicy';

vi.mock('server-only', () => ({}));
const f = vi.hoisted(() => ({ rows: [] as { userId: string; cohortId: string; lessonId: string; chunkId: string; completedAt: Date }[] }));
vi.mock('@/src/server/infrastructure/db/mongodb/client', () => ({ connectToMongoDB: async () => {} }));
vi.mock('@/src/server/database/mongo/models/UserChunkProgress', () => ({ UserChunkProgress: {
  find: ({ userId, cohortId }: { userId: string; cohortId: string }) => ({ lean: () => ({ exec: async () => f.rows.filter((row) => row.userId === userId && row.cohortId === cohortId) }) }),
} }));
vi.mock('@/src/server/infrastructure/push/webPush', () => ({ sendPush: vi.fn() }));
vi.mock('next/server', async (actual) => ({ ...await actual<typeof import('next/server')>(), after: vi.fn() }));

let lite: PGlite;
let prisma: typeof import('@/src/server/infrastructure/db/postgres/client').prisma;
let pieces: typeof import('../pieces');
let standing: typeof import('../standing');
let learn: typeof import('@/src/modules/social/server/activity').recordLearning;

const chunks = (...ids: string[]) => ids.map((id, order) => ({ id, order, text: 'long text' }));
const cohort = (id: string, visibility: 'PUBLIC' | 'INVITE_ONLY', isPublished: boolean) => prisma.cohort.create({ data: {
  id, title: id, creatorId: 'owner', visibility, isPublished,
  seasons: { create: { id: `${id}-s1`, title: 'One', order: 1, lessons: { create: { id: `${id}-l1`, title: 'L', order: 1, isPublished: true, chunks: chunks(`${id}-a`) } } } },
} });

beforeAll(async () => {
  lite = await openDatabase();
  ({ prisma } = await import('@/src/server/infrastructure/db/postgres/client'));
  pieces = await import('../pieces');
  standing = await import('../standing');
  ({ recordLearning: learn } = await import('@/src/modules/social/server/activity'));
  await prisma.user.createMany({ data: ['owner', 'member', 'stranger'].map((id) => ({ id, email: `${id}@test.dev`, username: id })) });
  await cohort('open', 'PUBLIC', true);
  await cohort('invited', 'INVITE_ONLY', true);
  await cohort('draft', 'PUBLIC', false);
  await prisma.cohortMember.createMany({ data: ['invited', 'draft'].map((cohortId) => ({ cohortId, userId: 'member' })) });
  await prisma.lesson.createMany({ data: [
    // Stored out of order, with old and odd ids.
    { id: 'open-l2', seasonId: 'open-s1', title: 'L', order: 2, isPublished: true, chunks: [{ chunkId: 'late', order: 2 }, { id: 7, order: 1 }, { id: 'late', order: 3 }, 'junk'] },
    { id: 'open-l3', seasonId: 'open-s1', title: 'L', order: 3, isPublished: false, chunks: chunks('hidden') },
    { id: 'open-l4', seasonId: 'open-s1', title: 'L', order: 4, isPublished: true, chunks: { not: 'a list' } },
  ] });
  await prisma.season.create({ data: { id: 'open-s2', cohortId: 'open', title: 'Two', order: 2, lessons: { create: { id: 'open-l5', title: 'L', order: 1, isPublished: true, chunks: chunks('x', 'y') } } } });
}, 60_000);
afterAll(async () => { await lite?.close(); });

let clock = 0;
const finish = (lessonId: string, ...ids: string[]) => {
  for (const chunkId of ids) f.rows.push({ userId: 'member', cohortId: 'open', lessonId, chunkId, completedAt: new Date(Date.UTC(2026, 0, 1, 0, clock++)) });
};
beforeEach(() => { f.rows = []; });

describe('findPieces', () => {
  it('lets in exactly whom accessibleCohortWhere lets in', async () => {
    const all = ['open', 'invited', 'draft'].map((id) => ({ cohortId: id, lessonId: `${id}-l1`, chunkId: `${id}-a` }));
    for (const userId of ['owner', 'member', 'stranger']) {
      const allowed = await prisma.cohort.findMany({ where: accessibleCohortWhere(userId), select: { id: true } });
      expect(await pieces.findPieces(userId, all)).toEqual(new Set(allowed.map(({ id }) => `${id}:${id}-l1:${id}-a`)));
    }
  });

  it('takes `id` and `chunkId`, words and numbers, but only in their own lesson and cohort', async () => {
    const found = async (lessonId: string, chunkId: string, cohortId = 'open') => (await pieces.findPieces('stranger', [{ cohortId, lessonId, chunkId }])).size;
    expect(await Promise.all([found('open-l2', '7'), found('open-l2', 'late'), found('open-l3', 'hidden')])).toEqual([1, 1, 1]);
    expect(await Promise.all([found('open-l1', '7'), found('open-l2', '7', 'invited'), found('open-l4', '7'), found('open-l2', 'gone')])).toEqual([0, 0, 0, 0]);
  });
});

describe('cohortStanding', () => {
  it('starts at the first piece and ignores hidden lessons and those without pieces', async () => {
    expect(await standing.cohortStanding('member', 'open')).toEqual({
      lessons: { 'open-l1': { done: 0, total: 1, next: 'open-a' }, 'open-l2': { done: 0, total: 2, next: '7' }, 'open-l5': { done: 0, total: 2, next: 'x' } },
      last: null, next: { lessonId: 'open-l1', chunkId: 'open-a' }, finished: false,
    });
  });

  it('goes on in the lesson learned last, then after it, then from the top', async () => {
    finish('open-l2', '7');
    expect(await standing.cohortStanding('member', 'open')).toMatchObject({ last: { lessonId: 'open-l2', chunkId: '7', at: expect.any(String) }, next: { lessonId: 'open-l2', chunkId: 'late' } });
    finish('open-l2', 'late');
    expect((await standing.cohortStanding('member', 'open')).next).toEqual({ lessonId: 'open-l5', chunkId: 'x' });
    finish('open-l5', 'y', 'x');
    expect((await standing.cohortStanding('member', 'open')).next).toEqual({ lessonId: 'open-l1', chunkId: 'open-a' });
    finish('open-l1', 'open-a');
    expect(await standing.cohortStanding('member', 'open')).toMatchObject({ next: null, finished: true });
  });

  it('does not count pieces that are gone or hidden towards the end', async () => {
    finish('open-l1', 'open-a', 'removed', 'removed-too');
    finish('open-l3', 'hidden');
    finish('open-l5', 'x');
    expect(await standing.whatEnded('member', 'open', ['x'])).toEqual({ finished: false, seasons: [] });
  });
});

describe('the end of a season and of a cohort', () => {
  const did = (chunkId: string) => learn({ userId: 'member', cohortId: 'open', chunkIds: [chunkId], pieces: 1, seconds: 60 });

  it('is said once, whatever the order, and kept as moments', async () => {
    finish('open-l5', 'x');
    expect((await did('x'))?.ended).toBeNull();
    finish('open-l5', 'y');
    expect((await did('y'))?.ended).toEqual({ seasonId: 'open-s2' });
    finish('open-l2', '7', 'late');
    finish('open-l1', 'open-a');
    // Two last finishes at once: only one of them ends it.
    const both = await Promise.all([did('open-a'), did('late')]);
    expect(both.map((day) => day?.ended).filter(Boolean)).toEqual([{ seasonId: 'open-s1', cohort: true }]);

    const moments = await prisma.socialEvent.findMany({ where: { userId: 'member', kind: { in: ['SEASON', 'FINISHED'] } }, orderBy: { key: 'asc' }, select: { key: true, data: true } });
    expect(moments).toEqual([
      { key: 'FINISHED:open', data: { cohortId: 'open' } },
      { key: 'SEASON:open:open-s1', data: { cohortId: 'open', seasonId: 'open-s1' } },
      { key: 'SEASON:open:open-s2', data: { cohortId: 'open', seasonId: 'open-s2' } },
    ]);
  });

  it('is not said again when a piece joins a cohort that was complete', async () => {
    finish('open-l1', 'open-a');
    finish('open-l2', '7', 'late');
    finish('open-l5', 'x', 'y', 'z');
    await prisma.season.create({ data: { id: 'open-s3', cohortId: 'open', title: 'Three', order: 3, lessons: { create: { id: 'open-l6', title: 'L', order: 1, isPublished: true, chunks: chunks('extra') } } } });
    finish('open-l6', 'extra');
    expect((await did('extra'))?.ended).toBeNull();
  });
});
