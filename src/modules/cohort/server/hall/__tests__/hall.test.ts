import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { openDatabase } from '@/src/modules/messaging/server/chat/__tests__/database';
import { heroes, learned, perDay, podium, type Hour } from '../rank';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ unstable_cache: (work: unknown) => work }));
const f = vi.hoisted(() => ({ hours: [] as { userId: string; hour: string; seconds: number }[] }));
vi.mock('@/src/server/infrastructure/db/mongodb/client', () => ({ connectToMongoDB: async () => {} }));
vi.mock('@/src/server/database/mongo/models/UserChunkProgress', () => ({ UserChunkProgress: {
  aggregate: ([{ $match }]: { $match: { userId?: string } }[]) => ({ exec: async () => f.hours.filter(({ userId }) => !$match.userId || userId === $match.userId) }),
} }));

const hours = (userId: string, day: string, minutes: number): Hour => ({ userId, hour: `${day}T10`, seconds: minutes * 60 });

describe('ranking', () => {
  it('puts hours on everybody’s own calendar and caps a day', () => {
    const days = perDay([{ userId: 'a', hour: '2026-12-01T20', seconds: 600 }, hours('a', '2026-12-03', 900)], () => 'Asia/Kolkata').get('a')!;
    expect([...days.keys()]).toEqual(['2026-12-02', '2026-12-03']);
    expect(learned(days, '2026-12', '2026-12-31')).toBe(250);
  });
  it('never shows the last of those who took part', () => {
    expect([podium([1, 2]), podium([1, 2, 3]), podium([1, 2, 3, 4])]).toEqual([[], [1, 2], [1, 2, 3]]);
  });
  it('compares a week with the same person’s week before, and not somebody new', () => {
    const people = perDay([hours('grew', '2026-12-10', 20), hours('grew', '2026-12-20', 80), hours('new', '2026-12-20', 200), hours('same', '2026-12-10', 60), hours('same', '2026-12-20', 70)], () => 'UTC');
    expect(heroes(people, '2026-12-22')).toEqual([{ id: 'grew', count: 60 }]);
  });
});

describe('the hall', () => {
  let lite: PGlite;
  let prisma: typeof import('@/src/server/infrastructure/db/postgres/client').prisma;
  let hallOf: typeof import('../hall.service').hallOf;
  const ids = ['ann', 'bo', 'cy', 'di', 'ed', 'flo'];

  beforeAll(async () => {
    lite = await openDatabase();
    ({ prisma } = await import('@/src/server/infrastructure/db/postgres/client'));
    ({ hallOf } = await import('../hall.service'));
  }, 60_000);
  afterAll(async () => { await prisma.$disconnect(); await lite.close(); });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T12:00:00Z') });
    await prisma.cohort.deleteMany();
    await prisma.user.deleteMany();
    await prisma.user.createMany({ data: [...ids.map((id) => ({ id, name: `${id} Last`, username: id, email: `${id}@x.dev` })), { id: 'guest', name: 'Guest', username: 'guest-undone', email: 'guest@undone.com' }] });
    await prisma.cohort.create({ data: { id: 'co', title: 'C', creatorId: 'ann', members: { create: [...ids, 'guest'].map((userId) => ({ userId })) } } });
    // Time is shown to people who follow them, unless they say otherwise.
    await prisma.follow.createMany({ data: ids.flatMap((followerId) => ids.filter((id) => id !== followerId).map((followeeId) => ({ followerId, followeeId, acceptedAt: new Date() }))) });
    f.hours = [hours('ann', '2026-12-05', 100), hours('bo', '2026-12-05', 90), hours('cy', '2026-12-05', 80), hours('di', '2026-12-05', 70), hours('guest', '2026-12-05', 200), hours('gone', '2026-12-05', 220)];
  });
  const explorers = async (who = 'flo') => (await hallOf(who, 'co')).month?.champions.find(({ field }) => field === 'explorers')?.people.map(({ person }) => person.id);

  it('leaves out the shared guest, whoever left, and whoever is blocked', async () => {
    expect(await explorers()).toEqual(['ann', 'bo', 'cy']);
    await prisma.userBlock.create({ data: { blockerId: 'ann', blockedId: 'flo' } });
    expect(await explorers()).toEqual(['bo', 'cy']);
    expect(await explorers('bo')).toEqual(['ann', 'bo', 'cy']);
  });

  it('keeps the time of private people to themselves, who still see their own', async () => {
    await prisma.socialProfile.create({ data: { userId: 'ann', friendCode: 'x', streak: 4, longestStreak: 9, lastDoneDay: '2026-12-22', privacy: { days: 'me' } } });
    expect(await explorers()).toEqual(['bo', 'cy']);
    expect((await hallOf('ann', 'co')).you).toEqual({ minutes: 100, streak: 4, saves: 0 });
  });

  it('shows time and legends only to those the person lets see their days', async () => {
    await prisma.socialEvent.create({ data: { userId: 'ann', kind: 'FINISHED', key: 'FINISHED:co' } });
    await prisma.follow.deleteMany({ where: { followerId: 'flo', followeeId: 'ann' } });
    expect(await explorers()).toEqual(['bo', 'cy']);
    expect((await hallOf('flo', 'co')).legends).toEqual([]);
    expect((await hallOf('bo', 'co')).legends).toHaveLength(1);
    await prisma.socialProfile.create({ data: { userId: 'ann', friendCode: 'x', privacy: { days: 'everyone' } } });
    expect(await explorers()).toEqual(['ann', 'bo', 'cy']);
  });

  it('counts saves of notes in this cohort and likes on answers, not for oneself', async () => {
    for (const [ownerId, savers] of [['ann', ['bo', 'cy', 'di']], ['bo', ['ann', 'cy']], ['cy', ['ann']]] as const) {
      await prisma.sharedNote.create({ data: { ownerId, noteId: 'n', title: 't', kind: 'canvas', cohorts: { create: { cohortId: 'co' } }, saves: { create: savers.map((userId) => ({ userId })) } } });
    }
    const { id: channelId } = await prisma.channel.create({ data: { name: 'c', community: { create: { cohortId: 'co' } } } });
    const asked = await prisma.message.create({ data: { channelId, authorId: 'flo', content: '?', messageSequence: 1 } });
    for (const [at, [authorId, by]] of ([['ann', ['flo', 'bo']], ['bo', ['flo']], ['cy', ['flo']], ['flo', ['ann', 'bo', 'cy', 'di']]] as const).entries()) {
      await prisma.message.create({ data: { channelId, authorId, content: '!', messageSequence: at + 2, replyToId: asked.id, reactions: { create: [...by.map((userId) => ({ userId, emoji: '👍' })), { userId: by[0], emoji: '🔥' }, { userId: authorId, emoji: '👍' }] } } });
    }
    const { month } = await hallOf('flo', 'co');
    const field = (name: string) => month!.champions.find((one) => one.field === name)!.people.map(({ person, count }) => [person.id, count]);
    expect(field('sages')).toEqual([['ann', 3], ['bo', 2]]);
    expect(field('guides')).toEqual([['ann', 2], ['bo', 1]]);
  });

  it('shows running streaks this month and the longest ones for all time', async () => {
    await prisma.socialProfile.createMany({ data: [['ann', 0, 40], ['bo', 12, 12], ['cy', 7, 20], ['di', 3, 3]].map(([userId, streak, longestStreak]) => ({ userId: userId as string, friendCode: userId as string, streak: streak as number, longestStreak: longestStreak as number, lastDoneDay: '2026-12-21' })) });
    const { month, ever } = await hallOf('flo', 'co');
    const streaks = (list: typeof ever) => list.find(({ field }) => field === 'consistency')!.people.map(({ person, count }) => [person.id, count]);
    expect(streaks(month!.champions)).toEqual([['bo', 12], ['cy', 7]]);
    expect(streaks(ever)).toEqual([['ann', 40], ['cy', 20], ['bo', 12]]);
  });

  it('shows last month’s champions until this month has some', async () => {
    f.hours = f.hours.map((one) => ({ ...one, hour: one.hour.replace('-12-', '-11-') }));
    expect((await hallOf('flo', 'co')).month).toMatchObject({ of: '2026-11', now: false });
  });

  it('ranks nobody in a small cohort, only what they did together', async () => {
    await prisma.cohortMember.deleteMany({ where: { userId: { in: ['di', 'ed', 'flo', 'guest'] } } });
    await prisma.socialEvent.create({ data: { userId: 'bo', kind: 'FINISHED', key: 'FINISHED:co' } });
    const hall = await hallOf('ann', 'co');
    expect(hall).toMatchObject({ month: null, ever: [], hero: null, together: { notes: 0, rooms: 0, messages: 0 } });
    expect(hall.legends.map(({ person }) => person.name)).toEqual(['bo']);
  });
});
