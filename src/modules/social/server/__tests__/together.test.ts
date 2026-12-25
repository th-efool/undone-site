import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({ after: vi.fn() }));

const db = vi.hoisted(() => ({
  $transaction: vi.fn(), $queryRaw: vi.fn(),
  user: { findUniqueOrThrow: vi.fn() },
  conversation: { findFirst: vi.fn() },
  together: { findUnique: vi.fn(), findMany: vi.fn(), updateMany: vi.fn(), update: vi.fn(), create: vi.fn(), count: vi.fn() },
  togetherSeat: { create: vi.fn(), update: vi.fn(), updateMany: vi.fn(), updateManyAndReturn: vi.fn(), findMany: vi.fn() },
  friendship: { findMany: vi.fn() },
  sideBySide: { createMany: vi.fn() },
}));
const mocks = vi.hoisted(() => ({ friendOf: vi.fn(), blocked: vi.fn(), tell: vi.fn(), lock: vi.fn(), showUp: vi.fn(), thank: vi.fn(), badges: vi.fn(), post: vi.fn(), change: vi.fn() }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: db }));
vi.mock('@/src/server/infrastructure/db/postgres/repositories/chatCards.repo', () => ({ changeCard: mocks.change, postCard: mocks.post, directKey: (a: string, b: string) => [a, b].sort().join(':') }));
vi.mock('../badges', () => ({ checkBadgesLater: mocks.badges }));
vi.mock('../days', () => ({ showUp: mocks.showUp, thank: mocks.thank }));
vi.mock('../people', async (original) => ({ ...await original<typeof import('../people')>(), friendOf: mocks.friendOf, blockedWith: mocks.blocked, tell: mocks.tell, lockProfile: mocks.lock, wasHere: vi.fn() }));

import { SocialError } from '../people';
import { act, clocksAround, close, stay } from '../together';

const NOW = new Date('2026-12-25T18:00:00Z');
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const seat = (userId: string, over: object = {}) => ({
  togetherId: 't', userId, doing: null, joinedAt: at(-25), seenAt: at(0), leftAt: null, went: null,
  user: { id: userId, name: userId[0].toUpperCase() + userId.slice(1), username: userId, image: null, socialProfile: { look: null, timezone: 'UTC' }, parcels: [] }, ...over,
});
const clock = (over: object = {}) => ({ id: 't', hostId: 'maya', channelId: 'chat', messageId: 'card', minutes: 25, place: 'beach', startedAt: at(-25), endsAt: at(0), closedAt: null, seats: [seat('maya'), seat('lena')], ...over });
const running = (over: object = {}) => clock({ startedAt: at(-5), endsAt: at(20), seats: [seat('maya', { joinedAt: at(-5) })], ...over });
const lastCard = () => mocks.change.mock.lastCall![2];

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now: NOW });
  db.$transaction.mockImplementation((run: (tx: typeof db) => unknown) => run(db));
  db.user.findUniqueOrThrow.mockResolvedValue({ id: 'lena', name: 'Lena Okafor', username: 'lena', image: null, email: 'lena@undone.dev', restriction: null });
  db.together.updateMany.mockResolvedValue({ count: 0 });
  db.together.count.mockResolvedValue(0);
  db.togetherSeat.updateMany.mockResolvedValue({ count: 1 });
  db.togetherSeat.updateManyAndReturn.mockResolvedValue([]);
  db.friendship.findMany.mockResolvedValue([{ lowId: 'lena', highId: 'maya' }]);
  db.conversation.findFirst.mockResolvedValue({ kind: 'DIRECT' });
  mocks.friendOf.mockResolvedValue({ id: 'maya', name: 'Maya' });
  mocks.blocked.mockResolvedValue(new Set());
  mocks.post.mockResolvedValue({ messageId: 'card', channelId: 'chat' });
  mocks.showUp.mockImplementation(async (_: unknown, userId: string) => ({ userId }));
});

describe('how long somebody was there', () => {
  const end = at(0);
  it.each([
    ['until it rang', {}, 25],
    ['until they stood up', { leftAt: at(-13) }, 12],
    ['until their last sign of life', { seenAt: at(-16) }, 9],
    ['until it rang, for whoever missed a sign or two', { seenAt: at(-3) }, 25],
    ['only from when they came', { joinedAt: at(-9) }, 9],
    ['until it rang, for whoever leaves later', { leftAt: at(4) }, 25],
  ])('%s', (_, over, minutes) => {
    expect(stay(end, { ...seat('maya'), ...over }).long).toBe(minutes * 60_000);
  });
});

describe('when it rings', () => {
  it('counts once, however many ask at the same moment', async () => {
    db.together.updateMany.mockResolvedValueOnce({ count: 1 });
    db.together.findUnique.mockResolvedValue(clock({ closedAt: NOW }));
    expect(await Promise.all([close('t'), close('t')])).toEqual([true, false]);
    expect(mocks.showUp.mock.calls.map(([, id]) => id)).toEqual(['lena', 'maya']);
    expect(mocks.thank).toHaveBeenCalledTimes(2);
    expect(db.sideBySide.createMany).toHaveBeenCalledExactlyOnceWith({ data: [{ lowId: 'lena', highId: 'maya', day: '2026-12-25' }], skipDuplicates: true });
    expect(mocks.badges).toHaveBeenCalledWith('lena', 'maya');
    expect(lastCard()).toMatchObject({ card: 'together', over: true });
  });

  it('gives no day for less than ten minutes, and no evening for less than five or for strangers', async () => {
    db.together.updateMany.mockResolvedValue({ count: 1 });
    db.together.findUnique.mockResolvedValue(clock({ closedAt: NOW, seats: [seat('maya'), seat('lena', { joinedAt: at(-9) }), seat('kai', { joinedAt: at(-4) })] }));
    await close('t');
    expect(mocks.showUp.mock.calls.map(([, id]) => id)).toEqual(['maya']);
    expect(db.sideBySide.createMany).toHaveBeenLastCalledWith(expect.objectContaining({ data: [{ lowId: 'lena', highId: 'maya', day: '2026-12-25' }] }));
    db.friendship.findMany.mockResolvedValue([]);
    await close('t');
    expect(db.sideBySide.createMany).toHaveBeenLastCalledWith(expect.objectContaining({ data: [] }));
  });

  it('leaves a print in the chat of two when it was open to everybody', async () => {
    db.together.updateMany.mockResolvedValue({ count: 1 });
    db.together.findUnique.mockResolvedValue(clock({ channelId: null, messageId: null, closedAt: NOW }));
    await close('t');
    expect(mocks.post).toHaveBeenCalledWith(db, expect.objectContaining({ fromId: 'maya', toId: 'lena', silent: true }));
    expect(db.together.update).toHaveBeenCalledWith({ where: { id: 't' }, data: { messageId: 'card', channelId: 'chat' } });
  });
});

describe('sitting down', () => {
  const join = () => act('lena', { action: 'join', id: 't', doing: ' that   email ' });

  it('takes a place, stands up elsewhere and leaves the clock as it is', async () => {
    db.together.findUnique.mockResolvedValue(running());
    db.togetherSeat.updateManyAndReturn.mockResolvedValue([{ togetherId: 'other' }]);
    await join();
    expect(db.togetherSeat.create).toHaveBeenCalledWith({ data: { togetherId: 't', userId: 'lena', doing: 'that email', joinedAt: NOW, seenAt: NOW } });
    expect(db.together.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: 'other', closedAt: null }) }));
    expect(db.together.update).not.toHaveBeenCalled();
    expect(mocks.tell).toHaveBeenCalledExactlyOnceWith('maya', expect.objectContaining({ type: 'together_joined', ref: '/social?chat=chat' }));
  });

  it('is harmless twice, and nobody hears about it again', async () => {
    db.together.findUnique.mockResolvedValue(running({ seats: [seat('maya'), seat('lena', { joinedAt: at(-3) })] }));
    await join();
    expect(db.togetherSeat.create).not.toHaveBeenCalled();
    expect(db.togetherSeat.update).toHaveBeenCalledWith(expect.objectContaining({ data: { seenAt: NOW, doing: 'that email' } }));
    expect(mocks.tell).not.toHaveBeenCalled();
  });

  it('keeps the time from before when somebody comes back', async () => {
    db.together.findUnique.mockResolvedValue(running({ seats: [seat('maya'), seat('lena', { joinedAt: at(-14), leftAt: at(-2) })] }));
    await join();
    expect(db.togetherSeat.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ leftAt: null, joinedAt: at(-12) }) }));
  });

  it('is over two minutes before the end, and when every place is taken', async () => {
    db.together.findUnique.mockResolvedValue(running({ endsAt: at(1.9) }));
    await expect(join()).rejects.toMatchObject({ status: 409 });
    // Somebody took the last place while we looked: the second look happens with the row held.
    const seats = (count: number) => running({ seats: Array.from({ length: count }, (_, index) => seat(`p${index}`)) });
    db.together.findUnique.mockResolvedValueOnce(seats(7)).mockResolvedValue(seats(8));
    await expect(join()).rejects.toMatchObject({ status: 409 });
    expect(db.togetherSeat.create).not.toHaveBeenCalled();
  });

  it('is for friends, or for people of the group, never next to somebody blocked', async () => {
    db.together.findUnique.mockResolvedValue(running());
    mocks.friendOf.mockRejectedValue(new SocialError('You two are not friends yet.', 403));
    await expect(join()).rejects.toMatchObject({ status: 403 });
    db.conversation.findFirst.mockResolvedValue({ kind: 'GROUP' });
    await expect(join()).resolves.toBeDefined();
    db.conversation.findFirst.mockResolvedValue(null);
    await expect(join()).rejects.toMatchObject({ status: 404 });
    mocks.friendOf.mockResolvedValue({ id: 'maya' });
    mocks.blocked.mockResolvedValue(new Set(['kai']));
    db.together.findUnique.mockResolvedValue(running({ channelId: null, messageId: null, seats: [seat('maya'), seat('kai')] }));
    await expect(join()).rejects.toMatchObject({ status: 404 });
  });
});

describe('starting', () => {
  it('is not for the shared guest account, nor with strangers or in chats of others', async () => {
    mocks.friendOf.mockRejectedValue(new SocialError('You two are not friends yet.', 403));
    await expect(act('lena', { action: 'start', minutes: 25, userId: 'sam' })).rejects.toMatchObject({ status: 403 });
    db.conversation.findFirst.mockResolvedValue(null);
    await expect(act('lena', { action: 'start', minutes: 25, chatId: 'x' })).rejects.toMatchObject({ status: 404 });
    db.user.findUniqueOrThrow.mockResolvedValue({ id: 'guest', name: 'Guest', email: 'guest@undone.com', restriction: null });
    await expect(act('guest', { action: 'start', minutes: 25 })).rejects.toMatchObject({ status: 403 });
    expect(db.together.create).not.toHaveBeenCalled();
  });

  it('puts a card into the chat, and none when it is open to everybody', async () => {
    db.conversation.findFirst.mockResolvedValue({ kind: 'DIRECT', place: 'night', participants: [] });
    db.together.create.mockResolvedValue({ id: 't' });
    db.together.findUnique.mockResolvedValue(running({ channelId: null, messageId: null }));
    await expect(act('maya', { action: 'start', minutes: 25, userId: 'lena' })).resolves.toMatchObject({ chatId: 'chat', mine: true });
    expect(db.together.create).toHaveBeenCalledWith({ data: expect.objectContaining({ minutes: 25, place: 'night', endsAt: at(25) }) });
    expect(mocks.post).toHaveBeenCalledExactlyOnceWith(db, expect.objectContaining({ toId: 'lena', card: expect.objectContaining({ card: 'together', over: false }) }));
    await expect(act('maya', { action: 'start', minutes: 25 })).resolves.toMatchObject({ chatId: null });
    expect(mocks.post).toHaveBeenCalledTimes(1);
  });
});

describe('saying how it went', () => {
  it('before it rings also stands them up', async () => {
    db.together.findUnique.mockResolvedValue(running());
    await act('maya', { action: 'finish', id: 't', went: 'DONE' });
    expect(db.togetherSeat.update).toHaveBeenCalledWith(expect.objectContaining({ data: { went: 'DONE', leftAt: NOW } }));
  });

  it('afterwards changes nothing but the answer', async () => {
    db.together.findUnique.mockResolvedValue(clock({ closedAt: at(1) }));
    await act('maya', { action: 'finish', id: 't', went: 'NOT' });
    expect(db.togetherSeat.update).toHaveBeenCalledWith(expect.objectContaining({ data: { went: 'NOT' } }));
    expect(mocks.showUp).not.toHaveBeenCalled();
  });

  it('is not for whoever left', async () => {
    db.together.findUnique.mockResolvedValue(running({ seats: [seat('maya', { leftAt: at(-1) })] }));
    await expect(act('maya', { action: 'finish', id: 't', went: 'DONE' })).rejects.toMatchObject({ status: 409 });
  });
});

describe('signs of life', () => {
  it('show who fell silent, and give a clock only to whoever sits at it', async () => {
    db.together.findUnique.mockResolvedValue(running({ seats: [seat('maya', { seenAt: at(-5) }), seat('lena'), seat('kai', { leftAt: at(-1) })] }));
    expect((await act('lena', { action: 'here', id: 't' }))?.seats.map(({ left }) => left)).toEqual([true, false, true]);
    expect(await act('kai', { action: 'here', id: 't' })).toBeNull();
    expect(await act('tom', { action: 'here', id: 't' })).toBeNull();
  });
});

describe('clocks around me', () => {
  it('hides the ones with somebody blocked, and ends the ones that rang', async () => {
    db.$queryRaw.mockResolvedValue([{ id: 'old', rang: true }, { id: 'a', rang: false }, { id: 'b', rang: false }]);
    db.together.findMany.mockResolvedValue([running({ id: 'a', channelId: null, seats: [seat('maya'), seat('kai')] }), running({ id: 'b', channelId: null })]);
    expect((await clocksAround('lena', ['maya'], new Set(['kai']))).map(({ id }) => id)).toEqual(['b']);
    expect(db.together.updateMany).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ where: expect.objectContaining({ id: 'old' }) }));
  });
});
