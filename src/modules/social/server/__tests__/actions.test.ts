import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const db = vi.hoisted(() => ({
  user: { findUniqueOrThrow: vi.fn() },
  cohort: { findFirst: vi.fn() },
  socialProfile: { update: vi.fn(), updateMany: vi.fn(), findMany: vi.fn() },
  gemEntry: { create: vi.fn() },
  notification: { count: vi.fn(), updateMany: vi.fn() },
  parcel: { createMany: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
  activityDay: { update: vi.fn() },
  pledge: { findFirst: vi.fn() },
  $transaction: vi.fn(),
}));
const mocks = vi.hoisted(() => ({ friendOf: vi.fn(), tell: vi.fn(), lock: vi.fn(), openDay: vi.fn(), restored: vi.fn(), page: vi.fn() }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: db }));
vi.mock('../people', () => ({
  SocialError: class extends Error { constructor(message: string, readonly status = 400) { super(message); } },
  blockedWith: async () => new Set(), firstName: ({ name }: { name: string }) => name.split(' ')[0], friendOf: mocks.friendOf, lockProfile: mocks.lock,
  pair: vi.fn(), personSelect: {}, piecesIn: vi.fn(), tell: mocks.tell, toPerson: (user: { id: string }) => user, wornBy: (_: string, look: object, picked?: string) => ({ ...look, ...(picked && { outfit: picked }) }),
}));
vi.mock('../activity', () => ({ finishedPieces: vi.fn(), markRestored: mocks.restored, openDay: mocks.openDay, recordLearning: vi.fn() }));
vi.mock('../load', () => ({ OPENS_MS: 172_800_000, loadBodyDoubling: mocks.page, pledgeTitle: vi.fn(), seedOf: () => 1 }));


import { CLAIMS } from '../../shared/claims';
import { winBackPrice } from '../../shared/rules';
import { act } from '../actions';
import { sit } from '../sitting';

const broken = { streak: 0, longestStreak: 14, lastDoneDay: '2026-12-21', lostStreak: 14, lostDays: 1, lostOn: '2026-12-23', restores: 0, goal: 3, gems: 0, timezone: 'UTC' };

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation((run: (tx: typeof db) => unknown) => run(db));
  db.user.findUniqueOrThrow.mockResolvedValue({ id: 'tom', name: 'Tom Becker' });
  db.notification.count.mockResolvedValue(0);
  db.socialProfile.updateMany.mockResolvedValue({ count: 1 });
  mocks.friendOf.mockResolvedValue({ id: 'arjun', name: 'Arjun Mehta' });
  mocks.openDay.mockResolvedValue({ profile: broken, today: '2026-12-23', day: {} });
});

describe('saving a streak', () => {
  it('takes the gems from the helper and gives the days to the friend', async () => {
    const price = winBackPrice(broken);
    expect(price).toBeGreaterThan(0);
    await expect(act('tom', { action: 'rescue', userId: 'arjun' })).resolves.toEqual({ message: 'Arjun’s 14 days are back.' });
    expect(db.socialProfile.updateMany).toHaveBeenCalledWith({ where: { userId: 'tom', gems: { gte: price } }, data: { gems: { decrement: price } } });
    expect(db.socialProfile.update).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'arjun' }, data: expect.objectContaining({ streak: 14 }) }));
    expect(mocks.tell).toHaveBeenCalledWith('arjun', expect.objectContaining({ type: 'rescue' }));
  });

  it('changes nothing without enough gems, or once the chance has passed', async () => {
    db.socialProfile.updateMany.mockResolvedValue({ count: 0 });
    await expect(act('tom', { action: 'rescue', userId: 'arjun' })).rejects.toMatchObject({ status: 409 });
    mocks.openDay.mockResolvedValue({ profile: { ...broken, lostOn: '2026-12-22' }, today: '2026-12-23', day: {} });
    await expect(act('tom', { action: 'rescue', userId: 'arjun' })).rejects.toMatchObject({ status: 409 });
    expect(db.socialProfile.update).not.toHaveBeenCalled();
    expect(mocks.tell).not.toHaveBeenCalled();
  });

  it('is only for friends', async () => {
    mocks.friendOf.mockRejectedValue(new Error('not friends'));
    await expect(act('tom', { action: 'rescue', userId: 'stranger' })).rejects.toThrow('not friends');
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

describe('nudging', () => {
  it('sends one of our lines, never words of their own, and nothing to somebody who is done', async () => {
    mocks.page.mockResolvedValue({ feats: [], friends: [{ id: 'arjun', name: 'Arjun', done: false, lines: ['Ours.'] }] });
    mocks.lock.mockResolvedValue(broken);
    Object.assign(db, { nudge: { createMany: vi.fn().mockResolvedValue({ count: 1 }) } });
    await act('tom', { action: 'nudge', userId: 'arjun', line: 'Something nasty' });
    expect(mocks.tell).toHaveBeenCalledWith('arjun', expect.objectContaining({ body: 'Ours.' }));
    mocks.page.mockResolvedValue({ feats: [], friends: [{ id: 'arjun', name: 'Arjun', done: true, lines: [] }] });
    await expect(act('tom', { action: 'nudge', userId: 'arjun', line: 'Ours.' })).rejects.toMatchObject({ status: 409 });
  });
});

describe('inviting a friend to a cohort', () => {
  const secret = { title: 'Secret', visibility: 'INVITE_ONLY', inviteCode: 'code', creatorId: 'maya', members: [{ userId: 'tom', role: 'EXPLORER' }] };
  const invite = { action: 'invite', userId: 'arjun', cohortId: 'c1' } as const;
  it('hands out an invite-only link only for whoever runs the cohort', async () => {
    db.cohort.findFirst.mockResolvedValue(secret);
    await expect(act('tom', invite)).rejects.toMatchObject({ status: 403 });
    expect(mocks.tell).not.toHaveBeenCalled();
    db.cohort.findFirst.mockResolvedValue({ ...secret, creatorId: 'tom' });
    await act('tom', invite);
    expect(mocks.tell).toHaveBeenCalledWith('arjun', expect.objectContaining({ ref: '/invite/code' }));
  });
});

describe('getting dressed', () => {
  const look = { face: 'bun', outfit: 'coat', company: null, place: 'quay' } as const;
  it('only lets somebody wear what is theirs, and leaves an outfit a friend picked on for today', async () => {
    mocks.page.mockResolvedValue({ me: { owned: ['coat', 'quay'] } });
    mocks.openDay.mockResolvedValue({ profile: { userId: 'tom' }, today: '2026-12-23', day: { done: true } });
    await expect(act('tom', { action: 'dress', look: { ...look, outfit: 'astronaut' } })).rejects.toMatchObject({ status: 403 });
    expect(db.socialProfile.update).not.toHaveBeenCalled();
    db.parcel.findFirst.mockResolvedValue({ item: 'diver' });
    await act('tom', { action: 'dress', look });
    expect(db.socialProfile.update).toHaveBeenCalledWith({ where: { userId: 'tom' }, data: { look } });
    expect(db.activityDay.update).toHaveBeenCalledWith(expect.objectContaining({ data: { look: { ...look, outfit: 'diver' } } }));
  });

  it('picks a friend’s outfit once for each promise both kept', async () => {
    db.pledge.findFirst.mockResolvedValue(null);
    await expect(act('tom', { action: 'treat', pledgeId: 'p1', outfit: 'cape' })).rejects.toMatchObject({ status: 403 });
    db.pledge.findFirst.mockResolvedValue({ members: [{ userId: 'tom' }, { userId: 'arjun' }] });
    mocks.lock.mockResolvedValue(broken);
    db.parcel.createMany.mockResolvedValue({ count: 1 });
    await act('tom', { action: 'treat', pledgeId: 'p1', outfit: 'cape' });
    expect(mocks.tell).toHaveBeenCalledWith('arjun', expect.objectContaining({ type: 'dressed' }));
    db.parcel.createMany.mockResolvedValue({ count: 0 });
    await expect(act('tom', { action: 'treat', pledgeId: 'p1', outfit: 'cape' })).rejects.toMatchObject({ status: 409 });
  });
});

describe('leaving something and opening it', () => {
  const left = { action: 'leave', userId: 'arjun', item: 'lemon', text: 'My own words' } as const;
  it('is for whoever is in the photo, and keeps the shared guest account to our lines', async () => {
    await expect(act('tom', left)).rejects.toMatchObject({ status: 409 });
    mocks.openDay.mockResolvedValue({ profile: broken, today: '2026-12-23', day: { done: true } });
    mocks.lock.mockResolvedValue(broken);
    db.parcel.createMany.mockResolvedValue({ count: 1 });
    await act('tom', left);
    // The surprise is not in the message.
    expect(JSON.stringify(mocks.tell.mock.calls)).not.toContain('My own words');
    db.user.findUniqueOrThrow.mockResolvedValue({ id: 'guest', name: 'Guest', email: 'guest@undone.com' });
    await expect(act('guest', left)).rejects.toMatchObject({ status: 403 });
  });

  it('stays closed until my day is done, or two days have passed', async () => {
    const parcel = { id: 'x', fromId: 'arjun', openedAt: null, createdAt: new Date(), text: 'Hi' };
    db.parcel.findFirst.mockResolvedValue(parcel);
    db.parcel.updateMany.mockResolvedValue({ count: 1 });
    await expect(act('tom', { action: 'open', parcelId: 'x' })).rejects.toMatchObject({ status: 409 });
    db.parcel.findFirst.mockResolvedValue({ ...parcel, createdAt: new Date(Date.now() - 3 * 86_400_000) });
    await act('tom', { action: 'open', parcelId: 'x' });
    expect(mocks.tell).toHaveBeenCalledWith('arjun', expect.objectContaining({ type: 'left_opened' }));
  });
});

describe('true or nonsense', () => {
  it('counts the first guess only', async () => {
    db.parcel.findFirst.mockResolvedValue({ id: 'x', fromId: 'arjun', item: '0' });
    db.parcel.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    await act('tom', { action: 'guess', parcelId: 'x', truth: !CLAIMS[0].truth });
    expect(db.parcel.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { id: 'x', openedAt: null }, data: expect.objectContaining({ right: false }) }));
    await act('tom', { action: 'guess', parcelId: 'x', truth: CLAIMS[0].truth });
    expect(mocks.tell).toHaveBeenCalledTimes(1);
  });
});

describe('learning next to somebody', () => {
  it('tells the friend once a visit, and lets nobody sit with a stranger', async () => {
    mocks.lock.mockResolvedValue({ learningSince: null, seenAt: null, learningWith: null });
    db.socialProfile.findMany.mockResolvedValue([]);
    await sit('tom', { withId: 'arjun' });
    expect(mocks.tell).toHaveBeenCalledTimes(1);
    db.notification.count.mockResolvedValue(1);
    await sit('tom', { withId: 'arjun' });
    expect(mocks.tell).toHaveBeenCalledTimes(1);

    mocks.friendOf.mockRejectedValue(new Error('not friends'));
    await sit('tom', { withId: 'stranger' });
    expect(db.socialProfile.update).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ learningWith: null }) }));
    expect(mocks.tell).toHaveBeenCalledTimes(1);
  });
});
