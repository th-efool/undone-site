import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { openDatabase, somePeople } from '@/src/modules/messaging/server/chat/__tests__/database';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidateTag: vi.fn(), unstable_cache: (run: unknown) => run }));
vi.mock('@/src/modules/messaging/server/messaging/enrollment-effects.service', () => ({ syncEnrollmentMongoPreferences: vi.fn() }));

let prisma: typeof import('@/src/server/infrastructure/db/postgres/client')['prisma'];
let service: typeof import('../enrolment.service');
let policy: typeof import('../cohortAccessPolicy');
beforeAll(async () => {
  await openDatabase();
  ({ prisma } = await import('@/src/server/infrastructure/db/postgres/client'));
  [service, policy] = [await import('../enrolment.service'), await import('../cohortAccessPolicy')];
}, 60_000);

/** Maya made it, Sam moderates, Kai and Nora learn. */
beforeEach(async () => {
  await prisma.cohort.deleteMany();
  await somePeople();
  await prisma.cohort.create({ data: { id: 'c1', title: 'Bread club', isPublished: true, visibility: 'PRIVATE', creatorId: 'maya', members: { create: [{ userId: 'maya', role: 'CREATOR' }, { userId: 'sam', role: 'MODERATOR' }, { userId: 'kai' }, { userId: 'nora' }] } } as never });
});
const members = async () => (await prisma.cohortMember.findMany({ orderBy: { userId: 'asc' } })).map(({ userId }) => userId);

it('removes for good, by the creator and by a moderator', async () => {
  expect(await service.removeLearner('sam', 'c1', 'kai')).toBe(true);
  expect(await service.removeLearner('maya', 'c1', 'sam')).toBe(true);
  expect(await members()).toEqual(['maya', 'nora']);
  await expect(service.enrolLearner('kai', 'c1')).rejects.toThrow('can’t join');
  expect(await members()).toEqual(['maya', 'nora']);
});

it('is nobody else’s to do', async () => {
  for (const [by, whom] of [['nora', 'kai'], ['sam', 'maya'], ['sam', 'sam'], ['lena', 'kai'], ['maya', 'maya'], ['maya', 'lena']]) expect(await service.removeLearner(by, 'c1', whom)).toBe(false);
  expect(await members()).toHaveLength(4);
});

it('lets somebody who left come back, but nobody the creator blocked', async () => {
  await prisma.cohortMember.deleteMany({ where: { userId: 'nora' } });
  await service.enrolLearner('nora', 'c1');
  await expect(service.enrolLearner('arjun', 'c1')).rejects.toThrow('can’t join');
  expect(await members()).toEqual(['kai', 'maya', 'nora', 'sam']);
});

it('hides what the shared guest account made in private, also from itself', async () => {
  const seen = async (userId: string) => (await prisma.cohort.findMany({ where: policy.accessibleCohortWhere(userId) })).map(({ id }) => id);
  expect(await seen('kai')).toEqual(['c1']);
  await prisma.user.update({ where: { id: 'lena' }, data: { email: null } });
  await prisma.cohort.create({ data: { id: 'c2', title: 'Mine', creatorId: 'lena' } as never });
  expect(await seen('lena')).toEqual(['c2']);
  await prisma.user.update({ where: { id: 'lena' }, data: { email: 'guest@undone.com' } });
  expect(await seen('lena')).toEqual([]);
});
