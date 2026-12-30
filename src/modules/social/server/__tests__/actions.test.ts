import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const db = vi.hoisted(() => ({
  user: { findUniqueOrThrow: vi.fn() },
  cohort: { findFirst: vi.fn() },
  socialProfile: { update: vi.fn(), updateMany: vi.fn(), findMany: vi.fn() },
  gemEntry: { create: vi.fn() },
  notification: { count: vi.fn(), updateMany: vi.fn() },
  parcel: { createManyAndReturn: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
  activityDay: { update: vi.fn(), findUnique: vi.fn() },
  pledge: { findFirst: vi.fn() },
  userRestriction: { count: vi.fn() },
  userPreference: { findUnique: vi.fn() },
  socialEvent: { count: vi.fn() },
  $transaction: vi.fn(),
}));
const mocks = vi.hoisted(() => ({ friendOf: vi.fn(), tell: vi.fn(), lock: vi.fn(), openDay: vi.fn(), restored: vi.fn(), page: vi.fn(), post: vi.fn(), change: vi.fn() }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: db }));
vi.mock('../people', () => ({
  SocialError: class extends Error { constructor(message: string, readonly status = 400) { super(message); } },
  blockedWith: async () => new Set(), firstName: ({ name }: { name: string }) => name.split(' ')[0], friendOf: mocks.friendOf, lockProfile: mocks.lock,
  pair: vi.fn(), personSelect: {}, settled: vi.fn(), tell: mocks.tell, toPerson: (user: { id: string }) => user,
}));
vi.mock('../partners', () => ({ setPartner: vi.fn(), setPrompted: vi.fn(), setWord: vi.fn() }));
vi.mock('../feed', () => ({ CHEER_DAYS: 3, FEED_KINDS: ['STREAK'] }));
vi.mock('../activity', () => ({ finishedPieces: vi.fn(), piecesIn: vi.fn(), recordLearning: vi.fn() }));
vi.mock('../days', () => ({ markRestored: mocks.restored, openDay: mocks.openDay }));
vi.mock('../load', () => ({ readNotes: vi.fn(), seedOf: () => 1 }));
vi.mock('../today', () => ({ loadToday: mocks.page }));
vi.mock('../cards', () => ({ OPENS_MS: 86_400_000, changeBetween: mocks.change, pledgeTitle: vi.fn(), postBetween: mocks.post, promiseCard: vi.fn(), refreshPromise: vi.fn() }));

import { CLAIMS } from '../../shared/claims';
import { LEFT_LINES } from '../../shared/nudges';
import { winBackPrice } from '../../shared/rules';
import { act } from '../actions';

const broken = { streak: 0, longestStreak: 14, lastDoneDay: '2026-12-21', lostStreak: 14, lostDays: 1, lostOn: '2026-12-23', restores: 0, goal: 3, gems: 0, timezone: 'UTC' };

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation((run: (tx: typeof db) => unknown) => run(db));
  db.user.findUniqueOrThrow.mockResolvedValue({ id: 'tom', name: 'Tom Becker' });
  db.notification.count.mockResolvedValue(0);
  db.socialProfile.updateMany.mockResolvedValue({ count: 1 });
  mocks.friendOf.mockResolvedValue({ id: 'arjun', name: 'Arjun Mehta' });
  mocks.openDay.mockResolvedValue({ profile: broken, today: '2026-12-23', day: {} });
  mocks.lock.mockResolvedValue(broken);
  mocks.post.mockResolvedValue('/social?chat=c');
  mocks.change.mockResolvedValue('/social?chat=c');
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
    mocks.page.mockResolvedValue({ friends: [], people: [{ id: 'arjun', name: 'Arjun', in: false, lines: ['Ours.'] }] });
    Object.assign(db, { nudge: { createManyAndReturn: vi.fn().mockResolvedValue([{ id: 'n' }]) } });
    await act('tom', { action: 'nudge', userId: 'arjun', line: 'Something nasty' });
    expect(mocks.tell).toHaveBeenCalledWith('arjun', expect.objectContaining({ body: 'Ours.', ref: '/social?chat=c' }));
    expect(mocks.post).toHaveBeenCalledWith(db, 'tom', 'arjun', 'Ours.', { card: 'nudge', id: 'n', line: 'Ours.', answer: null, came: false });
    mocks.page.mockResolvedValue({ friends: [], people: [{ id: 'arjun', name: 'Arjun', in: true, lines: [] }] });
    await expect(act('tom', { action: 'nudge', userId: 'arjun', line: 'Ours.' })).rejects.toMatchObject({ status: 409 });
  });

  it('is for partners, except for a hello to a friend who is missing', async () => {
    const friend = { id: 'arjun', name: 'Arjun', in: false, private: false, nudged: false, lines: [] as string[] };
    mocks.page.mockResolvedValue({ people: [], friends: [friend] });
    await expect(act('tom', { action: 'nudge', userId: 'arjun', line: 'x' })).rejects.toMatchObject({ status: 403 });
    Object.assign(db, { nudge: { createManyAndReturn: vi.fn().mockResolvedValue([{ id: 'n' }]) } });
    mocks.page.mockResolvedValue({ people: [], friends: [{ ...friend, lines: ['Hello you.'] }] });
    await act('tom', { action: 'nudge', userId: 'arjun', line: 'Hello you.' });
    expect(mocks.tell).toHaveBeenCalledWith('arjun', expect.objectContaining({ title: 'Tom is thinking of you' }));
  });

  it.each([['off', 0, 0], ['gentle', 1, 0], ['gentle', 0, 1], ['normal', 1, 1]])('rings as often as they want: %s, after %i today', async (nudgeFrequency, before, rings) => {
    db.userPreference.findUnique.mockResolvedValue({ social: { nudgeFrequency } });
    db.notification.count.mockResolvedValue(before);
    Object.assign(db, { nudge: { createManyAndReturn: vi.fn().mockResolvedValue([{ id: 'n' }]) } });
    mocks.page.mockResolvedValue({ friends: [], people: [{ id: 'arjun', name: 'Arjun', in: false, lines: ['Ours.'] }] });
    await act('tom', { action: 'nudge', userId: 'arjun', line: 'Ours.' });
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.tell).toHaveBeenCalledTimes(rings);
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

describe('my creature', () => {
  it('is only ever a shape and a colour we know', async () => {
    await act('tom', { action: 'look', look: { shape: 'bean', color: 'teal', hat: 'x' } as never });
    expect(db.socialProfile.update).toHaveBeenCalledWith({ where: { userId: 'tom' }, data: { look: { shape: 'bean', color: 'teal' } } });
  });
});

describe('leaving something and opening it', () => {
  const left = { action: 'leave', userId: 'arjun', item: 'lemon', text: 'My own words' } as const;
  it('is for whoever did their day, and keeps the shared guest account to our lines', async () => {
    await expect(act('tom', left)).rejects.toMatchObject({ status: 409 });
    mocks.openDay.mockResolvedValue({ profile: broken, today: '2026-12-23', day: { done: true } });
    db.parcel.createManyAndReturn.mockResolvedValue([{ id: 'x' }]);
    await act('tom', left);
    // The surprise is neither in the message nor in the card, which both can read.
    expect(mocks.post.mock.lastCall![4]).toEqual({ card: 'present', id: 'x', ready: false, opened: false, item: null, text: null });
    expect(JSON.stringify([mocks.tell.mock.calls, mocks.post.mock.calls.map((call) => call.slice(1))])).not.toMatch(/My own words|lemon/);
    db.userRestriction.count.mockResolvedValue(1);
    await expect(act('tom', left)).rejects.toMatchObject({ status: 403 });
    await act('tom', { ...left, text: LEFT_LINES[0] });
    db.user.findUniqueOrThrow.mockResolvedValue({ id: 'guest', name: 'Guest', email: 'guest@undone.com' });
    await expect(act('guest', left)).rejects.toMatchObject({ status: 403 });
  });

  it('stays closed until my day is done, or a day has passed', async () => {
    const parcel = { id: 'x', fromId: 'arjun', openedAt: null, createdAt: new Date(), text: 'Hi' };
    db.parcel.findFirst.mockResolvedValue(parcel);
    db.parcel.updateMany.mockResolvedValue({ count: 1 });
    await expect(act('tom', { action: 'open', parcelId: 'x' })).rejects.toMatchObject({ status: 409 });
    db.parcel.findFirst.mockResolvedValue({ ...parcel, item: 'lemon', createdAt: new Date(Date.now() - 1.1 * 86_400_000) });
    expect(await act('tom', { action: 'open', parcelId: 'x' })).toEqual({ inside: { item: 'lemon', text: 'Hi' } });
    expect(mocks.tell).toHaveBeenCalledWith('arjun', expect.objectContaining({ type: 'left_opened' }));
    expect(mocks.change).toHaveBeenCalledWith('arjun', 'tom', { card: 'present', id: 'x', ready: true, opened: true, item: 'lemon', text: 'Hi' });
  });
});

describe('true or nonsense', () => {
  it('sends only the claim, never whether it is true', async () => {
    db.parcel.createManyAndReturn.mockResolvedValue([{ id: 'x' }]);
    await act('tom', { action: 'tease', userId: 'arjun', claim: 0 });
    expect(mocks.post.mock.lastCall![4]).toEqual({ card: 'claim', id: 'x', text: CLAIMS[0].text, result: null });
  });

  it('counts the first guess only', async () => {
    db.parcel.findFirst.mockResolvedValue({ id: 'x', fromId: 'arjun', item: '0' });
    db.parcel.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    await act('tom', { action: 'guess', parcelId: 'x', truth: !CLAIMS[0].truth });
    expect(db.parcel.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { id: 'x', openedAt: null }, data: expect.objectContaining({ right: false }) }));
    await act('tom', { action: 'guess', parcelId: 'x', truth: CLAIMS[0].truth });
    expect(mocks.tell).toHaveBeenCalledTimes(1);
    expect(mocks.change).toHaveBeenCalledExactlyOnceWith('arjun', 'tom', { card: 'claim', id: 'x', result: { right: false, truth: CLAIMS[0].truth, why: CLAIMS[0].why } });
  });
});
