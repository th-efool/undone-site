import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const db = vi.hoisted(() => ({ $transaction: vi.fn(), user: { findUniqueOrThrow: vi.fn() }, activityDay: { findMany: vi.fn() }, parcel: { findFirst: vi.fn() }, cohort: { findFirst: vi.fn() } }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: db }));
vi.mock('@/src/server/infrastructure/push/webPush', () => ({ sendPush: vi.fn() }));
vi.mock('../days', () => ({ openDay: vi.fn() }));

const { loadMyCard } = await import('../me');

beforeEach(() => vi.resetAllMocks());

it('is my last seven days, today last, dressed the way a friend picked', async () => {
  db.$transaction.mockResolvedValue({ profile: { streak: 4, look: null }, today: '2026-12-29', day: { pieces: 2, seconds: 1139, goal: 3, done: false } });
  db.user.findUniqueOrThrow.mockResolvedValue({ id: 'me', name: 'Maya Fernandes', username: 'maya', image: null });
  db.activityDay.findMany.mockResolvedValue([{ day: '2026-12-28', done: true, restored: false }, { day: '2026-12-27', done: false, restored: true }, { day: '2026-12-29', done: false, restored: false }]);
  db.parcel.findFirst.mockResolvedValue({ item: 'diver' });
  db.cohort.findFirst.mockResolvedValue({ id: 'c' });
  const card = await loadMyCard('me');
  expect(card).toMatchObject({ person: { fullName: 'Maya Fernandes' }, streak: 4, today: { pieces: 2, minutes: 18, left: 1, done: false }, look: { outfit: 'diver' }, runs: true });
  expect(card.week.map(({ day, state }) => `${day.slice(-2)} ${state}`)).toEqual(['23 off', '24 off', '25 off', '26 off', '27 kept', '28 done', '29 off']);
});
