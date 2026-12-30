import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../badges', () => ({ checkBadgesLater: vi.fn() }));
vi.mock('../closing', () => ({ closeBraceletsLater: vi.fn() }));
vi.mock('../cards', () => ({ changeBetween: vi.fn(), readyPresents: vi.fn(), refreshPromise: vi.fn() }));
const mocks = vi.hoisted(() => ({ lock: vi.fn(), gems: vi.fn(), moments: vi.fn() }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: {} }));
vi.mock('../people', async (original) => ({ ...await original<typeof import('../people')>(), lockProfile: mocks.lock, addGems: mocks.gems, addMoments: mocks.moments }));

import { countDay, openDay, showUp } from '../days';
import type { Tx } from '../people';

const tx = {
  socialProfile: { update: vi.fn() }, activityDay: { findUnique: vi.fn(), upsert: vi.fn(), count: vi.fn() }, parcel: { findFirst: vi.fn() },
  nudge: { updateManyAndReturn: vi.fn() }, pledgeMember: { findMany: vi.fn(), update: vi.fn() }, pledge: { updateMany: vi.fn() },
};
const profile = { userId: 'maya', timezone: 'Asia/Kolkata', goal: 3, streak: 4, longestStreak: 9, lastDoneDay: '2026-12-24', lostStreak: 0, lostDays: 0, lostOn: null, restores: 0, extra: 0, look: null };
const show = (from: string, minutes: number) => showUp(tx as unknown as Tx, 'maya', Date.parse(from), Date.parse(from) + minutes * 60_000);
const written = () => tx.activityDay.upsert.mock.lastCall![0];

beforeEach(() => {
  vi.resetAllMocks();
  mocks.lock.mockResolvedValue(profile);
  tx.activityDay.findUnique.mockResolvedValue(null);
  tx.activityDay.count.mockResolvedValue(0);
  tx.socialProfile.update.mockResolvedValue({ xp: 30 });
  tx.nudge.updateManyAndReturn.mockResolvedValue([{ id: 'n', fromId: 'kai' }]);
  tx.pledgeMember.findMany.mockResolvedValue([]);
});

it('keeps a promise to finish a cohort when it is finished, however many pieces it had when they promised', async () => {
  mocks.moments.mockResolvedValue(['FINISHED:co']);
  tx.pledgeMember.findMany.mockResolvedValue([{ pledgeId: 'p', userId: 'maya', done: 3, target: 9, pledge: { id: 'p', kind: 'COHORT', cohortId: 'co' } }]);
  tx.pledge.updateMany.mockResolvedValue({ count: 1 });
  const db = tx as unknown as Tx;
  const counted = await countDay(db, 'maya', await openDay(db, 'maya'), { pieces: 1, seconds: 60, cohortId: 'co', finished: true, seasons: [] });
  expect(counted).toMatchObject({ kept: ['p'], ended: { cohort: true } });
});

describe('a day that counts by showing up', () => {
  it('goes on with the streak, answers a nudge and invents no pieces', async () => {
    const counted = await show('2026-12-25T12:00:00Z', 25);
    expect(counted).toMatchObject({ step: { justDone: true, keep: { streak: 5, lastDoneDay: '2026-12-25' } }, nudges: [{ fromId: 'kai' }] });
    expect(written()).toMatchObject({ where: { userId_day: { day: '2026-12-25' } }, create: { pieces: 0, seconds: 0, done: true, doneMinute: 17 * 60 + 40 } });
  });

  it('changes nothing when the goal was reached before', async () => {
    mocks.lock.mockResolvedValue({ ...profile, streak: 5, lastDoneDay: '2026-12-25' });
    tx.activityDay.findUnique.mockResolvedValue({ pieces: 3, seconds: 700, goal: 3, done: true });
    const counted = await show('2026-12-25T12:00:00Z', 25);
    expect(counted.step).toMatchObject({ justDone: false, keep: { streak: 5 } });
    expect(written().update).toEqual({ pieces: 3, seconds: 700, done: true });
  });

  it('belongs to the evening it happened on, on their own calendar', async () => {
    // 23:45 to 00:35 in Kolkata: ten minutes were full before midnight.
    await show('2026-12-25T18:15:00Z', 50);
    expect(written()).toMatchObject({ where: { userId_day: { day: '2026-12-25' } }, create: { doneMinute: 23 * 60 + 55 } });
    // 23:52: they were not.
    await show('2026-12-25T18:22:00Z', 50);
    expect(written()).toMatchObject({ where: { userId_day: { day: '2026-12-26' } }, create: { doneMinute: 2 } });
  });

  it('moves a promise of minutes a day, when there were enough of them', async () => {
    const promise = (minutes: number) => ({ pledgeId: 'p', userId: 'maya', done: 1, target: 5, lastDay: '2026-12-24', pledge: { id: 'p', kind: 'TIME', minutes } });
    tx.pledgeMember.findMany.mockResolvedValue([promise(30)]);
    expect((await show('2026-12-25T12:00:00Z', 25)).moved).toEqual([]);
    tx.pledgeMember.findMany.mockResolvedValue([promise(15)]);
    expect((await show('2026-12-25T12:00:00Z', 25)).moved).toEqual(['p']);
    expect(tx.pledgeMember.update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ data: { done: 2, lastDay: '2026-12-25' } }));
  });
});
