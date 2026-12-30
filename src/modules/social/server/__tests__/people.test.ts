import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { openDatabase } from '@/src/modules/messaging/server/chat/__tests__/database';
import { AUDIENCES, DEFAULT_PRIVACY, PARTS, type Audience, type PeopleAction } from '../../shared/people';
import { mondayOf } from '../../shared/grades';
import { addDays, dayIn } from '../../shared/rules';

vi.mock('server-only', () => ({}));
vi.mock('@/src/server/infrastructure/push/webPush', () => ({ sendPush: vi.fn() }));
const mocks = vi.hoisted(() => ({ later: vi.fn() }));
vi.mock('next/server', async (actual) => ({ ...await actual<typeof import('next/server')>(), after: mocks.later }));

let lite: PGlite;
let prisma: typeof import('@/src/server/infrastructure/db/postgres/client').prisma;
let follows: typeof import('../follows');
let profile: typeof import('../profile');
let badges: typeof import('../badges');
let people: typeof import('../people');

beforeAll(async () => {
  lite = await openDatabase();
  ({ prisma } = await import('@/src/server/infrastructure/db/postgres/client'));
  follows = await import('../follows');
  profile = await import('../profile');
  badges = await import('../badges');
  people = await import('../people');
}, 60_000);
afterAll(async () => { await lite?.close(); });

const NAMES: Record<string, string> = { maya: 'Maya Fernandes', sam: 'Sam Osei', lena: 'Lena Okafor', kai: 'Kai Watanabe', tom: 'Tom Becker', guest: 'Guest Explorer' };
const today = dayIn('UTC');
beforeEach(async () => {
  mocks.later.mockReset();
  await lite.exec('TRUNCATE users, social_profiles, follows, friendships, user_blocks, notifications, activity_days, badges, side_by_side, pledges, pledge_members, person_reports, conversations, conversation_participants, channels, messages, nudges, social_parcels, social_events, gem_entries, rate_limit_buckets CASCADE');
  await prisma.user.createMany({ data: Object.entries(NAMES).map(([id, name]) => ({ id, name, username: id === 'guest' ? 'guest-undone' : id, email: id === 'guest' ? 'guest@undone.com' : `${id}@x.dev`, bio: `${name} says hi`, createdAt: new Date('2026-01-01') })) });
  await prisma.socialProfile.createMany({ data: Object.keys(NAMES).map((userId) => ({ userId, friendCode: `code-${userId}` })) });
});

const act = (who: string, input: Exclude<PeopleAction, { action: 'badges-seen' }>) => follows.actOnPerson(who, input);
const tie = async (a: string, b: string) => (await follows.tieOf(a, b)).tie;
const befriend = async (a: string, b: string) => { await act(a, { action: 'follow', userId: b }); await act(b, { action: 'accept', userId: a, back: true }); };
const friendships = () => prisma.friendship.count();
const notes = async (userId: string) => (await prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } })).map(({ title }) => title);
/** The friendship row says exactly what the two follows say. */
async function inStep() {
  const mutual = await prisma.follow.findMany({ where: { acceptedAt: { not: null } } });
  const both = mutual.filter((row) => row.followerId < row.followeeId && mutual.some((back) => back.followerId === row.followeeId && back.followeeId === row.followerId)).map((row) => `${row.followerId}:${row.followeeId}`).sort();
  expect((await prisma.friendship.findMany({ where: { acceptedAt: { not: null } } })).map((row) => `${row.lowId}:${row.highId}`).sort()).toEqual(both);
}

describe('following', () => {
  it('asks, takes back, and asks again without telling twice', async () => {
    expect(await act('maya', { action: 'follow', userId: 'sam' })).toEqual({ tie: 'asked', followsMe: false, asksMe: false });
    expect(await follows.tieOf('sam', 'maya')).toMatchObject({ tie: 'none', asksMe: true });
    expect(await act('maya', { action: 'unfollow', userId: 'sam' })).toMatchObject({ tie: 'none' });
    expect(await prisma.notification.count({ where: { userId: 'sam', isRead: false } })).toBe(0);
    await act('maya', { action: 'follow', userId: 'sam' });
    expect(await notes('sam')).toEqual(['Maya wants to follow you']);
  });

  it('follows at once when anyone may', async () => {
    await prisma.socialProfile.update({ where: { userId: 'sam' }, data: { open: true } });
    expect(await act('maya', { action: 'follow', userId: 'sam' })).toMatchObject({ tie: 'following' });
    expect(await tie('sam', 'maya')).toBe('follower');
    expect(await notes('sam')).toEqual(['Maya follows you now']);
    expect(await friendships()).toBe(0);
    // Following back asks, whatever Maya's own switch says: she only wanted to follow.
    await prisma.socialProfile.update({ where: { userId: 'maya' }, data: { open: true } });
    expect(await act('sam', { action: 'follow', userId: 'maya' })).toMatchObject({ tie: 'asked', followsMe: true });
    expect(await notes('maya')).toEqual(['Sam wants to be friends']);
    expect(await friendships()).toBe(0);
    expect(await act('maya', { action: 'accept', userId: 'sam', back: true })).toMatchObject({ tie: 'friends' });
    await inStep();
  });

  it('accepts with or without following back', async () => {
    await act('maya', { action: 'follow', userId: 'sam' });
    expect(await act('sam', { action: 'accept', userId: 'maya', back: false })).toMatchObject({ tie: 'follower', followsMe: true, asksMe: false });
    expect(await tie('maya', 'sam')).toBe('following');
    // Only let in to follow, so being friends is a new question.
    expect(await act('sam', { action: 'accept', userId: 'maya', back: true })).toMatchObject({ tie: 'asked' });
    expect(await act('maya', { action: 'accept', userId: 'sam', back: false })).toMatchObject({ tie: 'friends' });
    await act('lena', { action: 'follow', userId: 'sam' });
    expect(await act('sam', { action: 'accept', userId: 'lena', back: true })).toMatchObject({ tie: 'friends' });
    expect(await notes('lena')).toEqual(['You and Sam are friends now']);
    expect(await friendships()).toBe(2);
    await inStep();
    await expect(act('sam', { action: 'accept', userId: 'kai', back: true })).rejects.toMatchObject({ status: 404 });
    expect(await tie('sam', 'kai')).toBe('none');
  });

  it('declines, unfollows and removes a follower without a word', async () => {
    await act('maya', { action: 'follow', userId: 'sam' });
    await act('sam', { action: 'decline', userId: 'maya' });
    expect(await tie('maya', 'sam')).toBe('none');
    await befriend('maya', 'sam');
    const told = await prisma.notification.count();
    expect(await act('maya', { action: 'unfollow', userId: 'sam' })).toMatchObject({ tie: 'follower', followsMe: true });
    await inStep();
    await act('sam', { action: 'unfollow', userId: 'maya' });
    await befriend('maya', 'sam');
    expect(await act('maya', { action: 'remove-follower', userId: 'sam' })).toMatchObject({ tie: 'none', followsMe: false });
    // Nothing is left that lets Sam back in without asking.
    expect(await act('sam', { action: 'follow', userId: 'maya' })).toMatchObject({ tie: 'asked' });
    await act('sam', { action: 'unfollow', userId: 'maya' });
    await inStep();
    expect(await friendships()).toBe(0);
    expect(await prisma.notification.count({ where: { userId: 'sam' } })).toBe(told - await prisma.notification.count({ where: { userId: 'maya', type: { not: 'follow_request' } } }));
  });

  it('cannot be asked for ever by somebody who gets a no', async () => {
    for (let index = 0; index < 3; index += 1) {
      await act('maya', { action: 'follow', userId: 'sam' });
      await act('sam', { action: 'decline', userId: 'maya' });
    }
    await expect(act('maya', { action: 'follow', userId: 'sam' })).rejects.toMatchObject({ status: 429 });
    await expect(follows.befriendByLink('maya', 'code-sam')).rejects.toMatchObject({ status: 429 });
    // The other way round it is a different question.
    expect(await act('sam', { action: 'follow', userId: 'maya' })).toMatchObject({ tie: 'asked' });
  });

  it('has room for sixty friends on both sides', async () => {
    const crowd = Array.from({ length: 60 }, (_, index) => `p${index}`);
    await prisma.user.createMany({ data: crowd.map((id) => ({ id, name: id })) });
    await act('maya', { action: 'follow', userId: 'sam' });
    await prisma.friendship.createMany({ data: crowd.map((id) => ({ lowId: 'maya' < id ? 'maya' : id, highId: 'maya' < id ? id : 'maya', requesterId: id, acceptedAt: new Date() })) });
    await expect(act('sam', { action: 'accept', userId: 'maya', back: true })).rejects.toMatchObject({ status: 409 });
    expect(await tie('maya', 'sam')).toBe('asked');
  });

  it('declining does not touch somebody who follows already', async () => {
    await befriend('maya', 'sam');
    expect(await act('sam', { action: 'decline', userId: 'maya' })).toMatchObject({ tie: 'friends' });
  });

  it('makes friends once when both follow at the same moment', async () => {
    await Promise.all([act('maya', { action: 'follow', userId: 'sam' }), act('sam', { action: 'follow', userId: 'maya' })]);
    expect([await tie('maya', 'sam'), await tie('sam', 'maya'), await friendships()]).toEqual(['friends', 'friends', 1]);
    await inStep();
  });

  it('ends open promises with the friendship', async () => {
    await befriend('maya', 'sam');
    await prisma.pledge.create({ data: { createdBy: 'maya', kind: 'TIME', days: 7, status: 'ACTIVE', members: { create: [{ userId: 'maya', target: 5 }, { userId: 'sam', target: 5 }] } } });
    await act('sam', { action: 'unfollow', userId: 'maya' });
    expect((await prisma.pledge.findFirstOrThrow()).status).toBe('ENDED');
  });

  it('blocks both ways, and unblocking brings nothing back', async () => {
    await befriend('maya', 'sam');
    const told = await prisma.notification.count();
    expect(await act('maya', { action: 'block', userId: 'sam' })).toEqual({ tie: 'blocked', followsMe: false, asksMe: false });
    expect([await prisma.follow.count(), await friendships(), await prisma.notification.count()]).toEqual([0, 0, told]);
    await expect(act('sam', { action: 'follow', userId: 'maya' })).rejects.toMatchObject({ status: 404 });
    await expect(act('maya', { action: 'follow', userId: 'sam' })).rejects.toMatchObject({ status: 409 });
    // Sam learns nothing from the answer either.
    expect(await act('sam', { action: 'unblock', userId: 'maya' })).toEqual({ tie: 'none', followsMe: false, asksMe: false });
    expect(await tie('maya', 'sam')).toBe('blocked');
    // A block made elsewhere left the follows behind.
    await prisma.follow.create({ data: { followerId: 'sam', followeeId: 'maya', acceptedAt: new Date() } });
    expect(await act('maya', { action: 'unblock', userId: 'sam' })).toMatchObject({ tie: 'none', followsMe: false });
  });

  it('reports somebody, and blocks them too when asked', async () => {
    expect(await act('maya', { action: 'report', userId: 'sam', reason: 'mean', details: ' again ', block: true })).toMatchObject({ tie: 'blocked' });
    expect(await prisma.personReport.findFirst()).toMatchObject({ reporterId: 'maya', personId: 'sam', reason: 'mean', details: 'again', status: 'PENDING' });
  });

  it('keeps the shared guest account out of everything', async () => {
    for (const action of ['follow', 'unfollow', 'block', 'unblock', 'decline', 'remove-follower'] as const) await expect(act('guest', { action, userId: 'sam' })).rejects.toMatchObject({ status: 403 });
    await expect(act('sam', { action: 'follow', userId: 'guest' })).rejects.toMatchObject({ status: 409 });
    await expect(follows.befriendByLink('guest', 'code-sam')).rejects.toMatchObject({ status: 403 });
    await expect(act('sam', { action: 'follow', userId: 'sam' })).rejects.toMatchObject({ status: 400 });
    await expect(act('sam', { action: 'follow', userId: 'nobody' })).rejects.toMatchObject({ status: 404 });
  });

  it('only asks by link, and remembers who brought a new account only', async () => {
    await prisma.socialProfile.update({ where: { userId: 'maya' }, data: { open: true } });
    await follows.befriendByLink('sam', 'code-maya');
    expect([await tie('sam', 'maya'), await friendships()]).toEqual(['asked', 0]);
    expect(await notes('maya')).toEqual(['Sam wants to be friends']);
    await act('maya', { action: 'accept', userId: 'sam', back: true });
    expect(await tie('sam', 'maya')).toBe('friends');
    // The shared guest account has no link, and a new link ends the old one.
    await expect(follows.befriendByLink('sam', 'code-guest')).rejects.toMatchObject({ status: 404 });
    const { friendCode } = await profile.saveMySettings('lena', { newLink: true });
    await expect(follows.befriendByLink('kai', 'code-lena')).rejects.toMatchObject({ status: 404 });
    await follows.befriendByLink('kai', friendCode);
    expect(await tie('kai', 'lena')).toBe('asked');
    expect((await prisma.socialProfile.findUniqueOrThrow({ where: { userId: 'sam' } })).invitedById).toBeNull();
    await prisma.user.create({ data: { id: 'new', name: 'New One' } });
    await follows.befriendByLink('new', 'code-maya');
    await follows.befriendByLink('new', 'code-sam');
    expect((await prisma.socialProfile.findUniqueOrThrow({ where: { userId: 'new' } })).invitedById).toBe('maya');
    await act('maya', { action: 'block', userId: 'tom' });
    await expect(follows.befriendByLink('tom', 'code-maya')).rejects.toMatchObject({ status: 404 });
  });
});

describe('a profile', () => {
  const FIELD = { about: 'askMe', days: 'days', badges: 'badges', here: 'here' } as const;
  /** Puts something in every part, so that a missing part is hidden and not empty. */
  async function fill() {
    await prisma.socialProfile.update({ where: { userId: 'maya' }, data: { askMe: ['SECRET tides'], hereAt: new Date(), pinnedBadges: ['on-a-roll'] } });
    await prisma.badge.create({ data: { userId: 'maya', key: 'on-a-roll' } });
    await prisma.activityDay.createMany({ data: [today, addDays(today, -1)].flatMap((day) => ['maya', 'sam'].map((userId) => ({ userId, day, goal: 3, done: true }))) });
  }
  const stand: Record<string, () => Promise<unknown>> = {
    none: async () => undefined,
    asked: () => act('sam', { action: 'follow', userId: 'maya' }),
    follower: async () => { await act('maya', { action: 'follow', userId: 'sam' }); await act('sam', { action: 'accept', userId: 'maya', back: false }); },
    following: async () => { await act('sam', { action: 'follow', userId: 'maya' }); await act('maya', { action: 'accept', userId: 'sam', back: false }); },
    friends: () => befriend('sam', 'maya'),
    blocked: () => act('sam', { action: 'block', userId: 'maya' }),
  };
  const SEES: Record<string, Audience[]> = { none: ['everyone'], asked: ['everyone'], follower: ['everyone'], following: ['everyone', 'followers'], friends: ['everyone', 'followers', 'friends'], blocked: [] };

  it.each(Object.keys(stand))('shows somebody with the tie "%s" what is meant for them and leaves the rest out', async (which) => {
    await fill();
    await stand[which]();
    expect(await tie('sam', 'maya')).toBe(which);
    for (const audience of AUDIENCES) {
      await prisma.socialProfile.update({ where: { userId: 'maya' }, data: { privacy: Object.fromEntries(PARTS.map((part) => [part, audience])) } });
      const page = (await profile.loadProfile('sam', 'maya'))!;
      const open = SEES[which].includes(audience);
      expect(page.hidden).toEqual(open ? [] : [...PARTS]);
      for (const field of Object.values(FIELD)) expect(page[field] !== null, `${field} for ${audience}`).toBe(open);
      expect(!!page.us?.bracelet).toBe(open && which === 'friends');
      if (open) await expect(profile.listPeople('sam', 'maya', 'friends')).resolves.toMatchObject({ next: null });
      else await expect(profile.listPeople('sam', 'maya', 'friends')).rejects.toMatchObject({ status: 403 });
      // The numbers, the line and the face are always there.
      expect(page).toMatchObject({ bio: 'Maya Fernandes says hi', tie: which, counts: { friends: which === 'friends' ? 1 : 0 } });
    }
  });

  it('sends a stranger nothing about the hidden parts', async () => {
    await fill();
    await befriend('maya', 'lena');
    await prisma.socialProfile.update({ where: { userId: 'maya' }, data: { privacy: { about: 'friends', badges: 'me' } } });
    const page = (await profile.loadProfile('sam', 'maya'))!;
    expect(page.hidden).toEqual([...PARTS]);
    const sent = JSON.stringify(page);
    for (const secret of ['SECRET', 'on-a-roll', today, 'Lena', 'maya@x.dev', 'code-maya', 'privacy', 'timezone']) expect(sent).not.toContain(secret);
    expect(page).toMatchObject({ askMe: null, days: null, badges: null, here: null, us: null, message: 'ask', counts: { followers: 1, following: 1, friends: 1 } });
  });

  it('is not there for somebody they blocked, nor for a name that only looks alike', async () => {
    await act('maya', { action: 'block', userId: 'sam' });
    expect(await profile.loadProfile('sam', 'maya')).toBeNull();
    expect(await profile.personCard('sam', 'maya')).toBeNull();
    expect(await profile.listPeople('sam', 'maya', 'friends')).toBeNull();
    expect(await profile.loadProfile('lena', 'ma_a')).toBeNull();
    expect(await profile.loadProfile('lena', '@MAYA')).toMatchObject({ person: { id: 'maya' } });
    // The other way round there is a page, so that it can be undone.
    expect(await profile.loadProfile('maya', 'sam')).toMatchObject({ tie: 'blocked', message: 'none', hidden: [...PARTS] });
  });

  it('shows me my own page as others get it, and nobody else theirs', async () => {
    await fill();
    const mine = (await profile.loadProfile('maya', 'maya'))!;
    expect(mine).toMatchObject({ tie: 'me', hidden: [], us: null, message: 'none' });
    expect(mine.badges).toMatchObject({ got: [{ key: 'on-a-roll', fresh: true }], counts: { 'still-here': 2 } });
    const stranger = (await profile.loadProfile('maya', 'maya', 'everyone'))!;
    expect(stranger).toMatchObject({ tie: 'none', days: null, here: null, askMe: ['SECRET tides'], badges: { got: [{ fresh: false }], counts: null }, hidden: PARTS.filter((part) => DEFAULT_PRIVACY[part] !== 'everyone') });
    expect((await profile.loadProfile('maya', 'maya', 'followers'))!.hidden).toEqual(['here']);
    expect((await profile.loadProfile('maya', 'maya', 'friends'))!.hidden).toEqual([]);
    expect(await profile.loadProfile('sam', 'maya', 'friends')).toMatchObject({ tie: 'none', here: null });
  });

  it('draws four weeks from a Monday, and does not count today as lost', async () => {
    await prisma.activityDay.createMany({ data: [{ userId: 'maya', day: addDays(today, -1), goal: 3, done: true }, { userId: 'maya', day: addDays(today, -2), goal: 3, restored: true }] });
    const { marks } = (await profile.loadProfile('maya', 'maya'))!.days!;
    expect(marks).toHaveLength(28);
    expect(new Date(`${marks[0].day}T00:00:00Z`).getUTCDay()).toBe(1);
    const at = (day: string) => marks.find((one) => one.day === day);
    expect([at(addDays(today, -3))?.mark, at(addDays(today, -2))?.mark, at(addDays(today, -1))?.mark, at(today)?.mark]).toEqual(['out', 'kept', 'in', 'ahead']);
  });

  it('says what two friends did together', async () => {
    await befriend('maya', 'sam');
    await fill();
    await prisma.friendship.updateMany({ data: { acceptedAt: new Date(Date.now() - 5 * 86_400_000) } });
    await prisma.sideBySide.create({ data: { lowId: 'maya', highId: 'sam', day: today } });
    const page = (await profile.loadProfile('sam', 'maya'))!;
    expect(page.us).toMatchObject({ days: 2, evenings: 1, promises: 0, partner: 'none' });
    expect(page.us!.bracelet!.beads).toEqual([{ day: addDays(today, -1), kind: 'dot' }, { day: today, kind: 'star' }]);
  });

  it('says whether a first message lands at once', async () => {
    const message = async (from: string, to: string) => (await profile.personCard(from, to))!.message;
    expect(await message('maya', 'sam')).toBe('ask');
    await act('sam', { action: 'follow', userId: 'maya' });
    // Asking was his yes.
    expect([await message('maya', 'sam'), await message('sam', 'maya')]).toEqual(['open', 'ask']);
    const chat = await prisma.conversation.create({ data: { creatorId: 'sam', directKey: 'maya:sam', askedId: 'maya' } });
    expect(await message('sam', 'maya')).toBe('ask');
    await prisma.conversation.update({ where: { id: chat.id }, data: { askedId: null } });
    expect(await message('sam', 'maya')).toBe('open');
    expect([await message('guest', 'maya'), await message('maya', 'guest')]).toEqual(['ask', 'none']);
  });
});

describe('finding people', () => {
  const found = async (q: string, who = 'sam') => (await profile.searchPeople(who, q)).map(({ person }) => person.id);

  it('puts the exact username first, then friends, then people both know, then the rest', async () => {
    await prisma.user.createMany({ data: [['ann', 'Zoe Zed'], ['annex', 'Aaron A'], ['b1', 'Mary Ann Bee'], ['c1', 'Ann Cole'], ['d1', 'Joanna Dee']].map(([id, name]) => ({ id, name, username: id })) });
    await befriend('sam', 'c1');
    await befriend('c1', 'b1');
    expect(await found('ann')).toEqual(['ann', 'c1', 'b1', 'annex']);
    expect((await profile.searchPeople('sam', 'mary'))[0]).toMatchObject({ tie: 'none', why: 'Ann knows them', person: { name: 'Mary', fullName: 'Mary Ann Bee' } });
  });

  it('never finds me, blocked people, the guest account or everybody at once', async () => {
    expect(await found('sam')).toEqual([]);
    expect(await found('guest')).toEqual([]);
    expect(await found('%')).toEqual([]);
    expect(await found('_')).toEqual([]);
    expect(await found('\\')).toEqual([]);
    expect(await found('  ')).toEqual([]);
    expect(await found('@MAY')).toEqual(['maya']);
    await act('maya', { action: 'block', userId: 'sam' });
    expect(await found('maya')).toEqual([]);
    expect(await found('sam', 'maya')).toEqual([]);
  });

  it('leaves out whoever does not want to be found, except for friends and the exact username', async () => {
    await befriend('maya', 'lena');
    await befriend('maya', 'kai');
    await profile.saveMySettings('lena', { findable: false });
    // Another change keeps the switch.
    expect(await profile.saveMySettings('lena', { privacy: { days: 'me' } })).toMatchObject({ findable: false, privacy: { days: 'me' } });
    expect([await found('len'), await found('okafor'), await found('@lena'), await found('len', 'maya')]).toEqual([[], [], ['lena'], ['lena']]);
    expect((await profile.loadPeoplePage('kai')).suggested).toEqual([]);
    const { search } = await import('@/src/modules/messaging/server/chat/search');
    const inChats = async (id: string, q: string) => (await search({ id, guest: false }, q)).people.map((one) => one.id);
    expect([await inChats('sam', 'len'), await inChats('sam', 'lena'), await inChats('maya', 'len')]).toEqual([[], ['lena'], ['lena']]);
  });

  it('does not name shared friends of somebody who keeps the list to themselves', async () => {
    await befriend('maya', 'lena');
    await befriend('maya', 'sam');
    expect((await profile.personCard('sam', 'lena'))!.mutual).toMatchObject({ total: 1 });
    await profile.saveMySettings('lena', { privacy: { people: 'me' } });
    expect((await profile.personCard('sam', 'lena'))!.mutual).toEqual({ people: [], total: 0 });
    expect((await profile.loadPeoplePage('sam')).suggested).toEqual([]);
    expect((await profile.searchPeople('sam', 'lena'))[0].why).toBeNull();
  });

  it('suggests only with a true reason, and nobody I have a tie with', async () => {
    expect((await profile.loadPeoplePage('sam')).suggested).toEqual([]);
    await befriend('sam', 'maya');
    await befriend('maya', 'lena');
    await befriend('maya', 'kai');
    await act('sam', { action: 'follow', userId: 'kai' });
    await prisma.conversation.create({ data: { kind: 'GROUP', title: 'Night owls', creatorId: 'tom', participants: { create: ['tom', 'sam', 'lena', 'guest'].map((userId) => ({ userId })) } } });
    const page = await profile.loadPeoplePage('sam');
    expect(page.suggested.map(({ person, why }) => [person.id, why])).toEqual([['lena', 'Maya knows them'], ['tom', 'In Night owls with you']]);
    expect(page.friends.map(({ person }) => person.id)).toEqual(['maya']);
    expect((await profile.loadPeoplePage('kai')).asking.map(({ person }) => person.id)).toEqual(['sam']);
    await prisma.conversationParticipant.updateMany({ where: { userId: 'tom' }, data: { leftAt: new Date() } });
    expect((await profile.loadPeoplePage('sam')).suggested.map(({ person }) => person.id)).toEqual(['lena']);
  });

  it('lists people page by page', async () => {
    const crowd = Array.from({ length: 60 }, (_, index) => `p${String(index).padStart(2, '0')}`);
    await prisma.user.createMany({ data: crowd.map((id) => ({ id, name: id })) });
    await prisma.follow.createMany({ data: crowd.map((followerId) => ({ followerId, followeeId: 'sam', acceptedAt: new Date('2026-02-01') })) });
    const first = (await profile.listPeople('sam', 'sam', 'followers'))!;
    const second = (await profile.listPeople('sam', 'sam', 'followers', first.next!))!;
    expect([first.people.length, second.people.length, second.next]).toEqual([50, 10, null]);
    expect(new Set([...first.people, ...second.people].map(({ person }) => person.id)).size).toBe(60);
    expect((await profile.listPeople('sam', 'sam', 'following'))!.people).toEqual([]);
  });
});

describe('my settings', () => {
  it('changes what was sent and keeps the rest', async () => {
    await profile.saveMySettings('sam', { privacy: { days: 'me' }, askMe: ['tides', ' ', 'tides'] });
    expect(await profile.saveMySettings('sam', { open: true, name: ' Sam\n Osei‮ ', bio: '' })).toMatchObject({ open: true, askMe: ['tides'], privacy: { ...DEFAULT_PRIVACY, days: 'me' }, friendCode: 'code-sam' });
    expect(await prisma.user.findUnique({ where: { id: 'sam' } })).toMatchObject({ name: 'Sam Osei', bio: null });
    await expect(profile.saveMySettings('sam', { name: '‮' })).rejects.toMatchObject({ status: 400 });
    await expect(profile.saveMySettings('sam', { pinned: ['on-a-roll'] })).rejects.toMatchObject({ status: 400 });
    await prisma.badge.create({ data: { userId: 'sam', key: 'on-a-roll' } });
    expect((await profile.saveMySettings('sam', { pinned: ['on-a-roll'] })).pinned).toEqual(['on-a-roll']);
  });
});

describe('badges', () => {
  const has = async (userId: string) => Object.fromEntries((await badges.checkBadges(userId)).got.map(({ key, tier }) => [key, tier]));

  it('hands out tiers, raises them and never takes one back', async () => {
    await prisma.socialProfile.update({ where: { userId: 'sam' }, data: { longestStreak: 7 } });
    expect(await has('sam')).toEqual({ 'on-a-roll': 1 });
    await prisma.badge.updateMany({ data: { seenAt: new Date() } });
    await prisma.socialProfile.update({ where: { userId: 'sam' }, data: { longestStreak: 31 } });
    expect((await badges.checkBadges('sam')).got).toMatchObject([{ tier: 2, seenAt: null }]);
    await prisma.socialProfile.update({ where: { userId: 'sam' }, data: { longestStreak: 0 } });
    expect(await has('sam')).toEqual({ 'on-a-roll': 2 });
    await prisma.socialProfile.update({ where: { userId: 'guest' }, data: { longestStreak: 100 } });
    expect(await has('guest')).toEqual({});
  });

  it('counts photos the way the photo does', async () => {
    await befriend('sam', 'maya');
    await befriend('sam', 'lena');
    await prisma.friendship.updateMany({ data: { acceptedAt: new Date(Date.now() - 30 * 86_400_000) } });
    const done = (userId: string, ...back: number[]) => prisma.activityDay.createMany({ data: back.map((days) => ({ userId, day: addDays(today, -days), goal: 3, done: true })) });
    await done('sam', 1, 2, 3, 12);
    await done('maya', 1, 2, 3, 12);
    // Lena missed day 2, and twelve days ago she had been away so long that she was not in the frame.
    await done('lena', 1, 3);
    expect(await badges.countBadges('sam')).toMatchObject({ 'same-frame': 4, 'everybody-look-up': 2, 'got-everyone-here': 2, 'still-here': 4 });
  });

  it('counts promises, nudges, presents, evenings, groups and letters', async () => {
    await befriend('sam', 'maya');
    for (let index = 0; index < 2; index += 1) await prisma.pledge.create({ data: { createdBy: 'sam', kind: 'TIME', days: 7, status: 'KEPT', members: { create: [{ userId: 'sam', target: 5 }, { userId: 'maya', target: 5 }] } } });
    await prisma.nudge.createMany({ data: [{ fromId: 'sam', toId: 'maya', day: 'a', text: 'x', answeredAt: new Date() }, { fromId: 'maya', toId: 'sam', day: 'a', text: 'x', answeredAt: new Date(), excuse: 'dog' }, { fromId: 'maya', toId: 'sam', day: 'b', text: 'x' }] });
    await prisma.parcel.create({ data: { kind: 'LEFT', fromId: 'sam', toId: 'maya', key: 'a' } });
    await prisma.sideBySide.createMany({ data: [{ lowId: 'maya', highId: 'sam', day: 'a' }, { lowId: 'lena', highId: 'sam', day: 'a' }, { lowId: 'maya', highId: 'sam', day: 'b' }] });
    await prisma.conversation.create({ data: { kind: 'GROUP', title: 'Boat', creatorId: 'sam', participants: { create: ['sam', 'maya', 'lena', 'kai', 'tom'].map((userId) => ({ userId, ...(userId === 'tom' && { leftAt: new Date() }) })) } } });
    await prisma.conversation.create({ data: { kind: 'DIRECT', creatorId: 'sam', directKey: 'maya:sam', participants: { create: [{ userId: 'sam' }, { userId: 'maya' }] }, channel: { create: { id: 'dm', name: 'direct' } } } });
    const said = (authorId: string, day: string, messageSequence: number) => ({ channelId: 'dm', authorId, content: 'hi', messageSequence, createdAt: new Date(`${day}T10:00:00Z`) });
    await prisma.message.createMany({ data: [said('sam', '2026-12-01', 1), said('maya', '2026-12-01', 2), said('sam', '2026-12-02', 3), said('sam', '2026-12-03', 4), said('maya', '2026-12-03', 5)] });
    await prisma.socialProfile.update({ where: { userId: 'lena' }, data: { invitedById: 'sam' } });
    expect(await badges.countBadges('sam')).toMatchObject({
      'good-as-my-word': 2, 'same-again': 2, 'worth-a-nudge': 1, 'took-the-hint': 1, 'the-dog-ate-it': 1, 'left-you-something': 1, 'pull-up-a-chair': 2, 'full-boat': 4, 'pen-pals': 2, 'plus-one': 1,
    });
  });

  it('are looked at after the answer, and never fail what caused them', async () => {
    await befriend('sam', 'maya');
    expect(mocks.later).toHaveBeenCalledTimes(1);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = vi.spyOn(prisma.user, 'findUnique').mockRejectedValue(new Error('down') as never);
    await expect(mocks.later.mock.calls[0][0]()).resolves.toBeUndefined();
    broken.mockRestore();
    quiet.mockRestore();
  });
});

it('writes a sign of life once a minute at most', async () => {
  const now = new Date();
  expect((await people.wasHere('sam', now)).count).toBe(1);
  expect((await people.wasHere('sam', new Date(now.getTime() + 30_000))).count).toBe(0);
  expect((await people.wasHere('sam', new Date(now.getTime() + 61_000))).count).toBe(1);
});


describe('news', () => {
  it('stays unread until the page has said it', async () => {
    const { loadPulse, readNotes, takeNews } = await import('../load');
    await befriend('maya', 'sam');
    await people.tell('maya', { type: 'nudge', title: 'Sam nudged you', body: 'x', ref: '/social?chat=c' });
    const [news, ...more] = await takeNews('maya');
    expect([news.title, news.href, more]).toEqual(['You and Sam are friends now', '/social?to=sam', []]);
    expect(await takeNews('maya')).toEqual([news]);
    expect((await loadPulse('maya')).unread).toBe(1);
    // Nobody marks what is somebody else’s.
    await readNotes('sam', { in: [news.id] });
    expect((await loadPulse('maya')).unread).toBe(1);
    await readNotes('maya', { in: [news.id] });
    expect([await takeNews('maya'), (await loadPulse('maya')).unread]).toEqual([[], 0]);
  });
});

describe('friends who keep their days to themselves', () => {
  it('are on no stage and cannot be nudged', async () => {
    await befriend('maya', 'sam');
    await prisma.friendship.updateMany({ data: { partnerAt: new Date(), partnerById: 'maya' } });
    await prisma.activityDay.create({ data: { userId: 'sam', day: today, goal: 3, done: true, doneAt: new Date() } });
    const { loadToday } = await import('../today');
    expect((await loadToday('maya', 'UTC')).people.map(({ id }) => id)).toContain('sam');
    await profile.saveMySettings('sam', { privacy: { days: 'me' } });
    const page = await loadToday('maya', 'UTC');
    expect([page.people.map(({ id }) => id), page.friends.map(({ id, private: own, in: up }) => [id, own, up])]).toEqual([['maya'], [['sam', true, false]]]);
    const actions = await import('../actions');
    await expect(actions.act('maya', { action: 'cheer', userId: 'sam' })).rejects.toMatchObject({ status: 403, message: 'Sam keeps their days to themselves.' });
  });

  it('are asked for a promise three times a day at most', async () => {
    await befriend('maya', 'sam');
    const actions = await import('../actions');
    const ask = () => actions.act('maya', { action: 'pledge', userId: 'sam', time: 0 });
    for (let index = 0; index < 3; index += 1) {
      await ask();
      await actions.act('maya', { action: 'answer-pledge', pledgeId: (await prisma.pledge.findFirstOrThrow({ where: { status: 'PROPOSED' } })).id, accept: false });
    }
    await expect(ask()).rejects.toMatchObject({ status: 429 });
  });
});

describe('my own days on Today', () => {
  const mine = async () => (await (await import('../today')).loadToday('maya', 'UTC')).me;
  it('mentions gems only to somebody who has enough of them to bring a streak back', async () => {
    await prisma.socialProfile.update({ where: { userId: 'maya' }, data: { streak: 9, longestStreak: 9, lastDoneDay: addDays(today, -2), restores: 0, gems: 1 } });
    await prisma.activityDay.createMany({ data: [{ userId: 'maya', day: addDays(today, -2), goal: 3, done: true }, { userId: 'maya', day: addDays(today, -3), goal: 3, restored: true }] });
    expect(await mine()).toMatchObject({ week: ['off', 'off', 'off', 'kept', 'done', 'off', 'off'], lost: { streak: 9, covered: false, gems: null } });
    await prisma.socialProfile.update({ where: { userId: 'maya' }, data: { gems: 500 } });
    expect((await mine()).lost?.gems).toEqual({ price: expect.any(Number), saved: 500 });
  });
});

describe('partners', () => {
  const state = async (who: string, friend: string) => { const page = await (await import('../today')).loadToday(who, 'UTC'); return page.people.some(({ id }) => id === friend) ? 'partner' : page.friends.find(({ id }) => id === friend)?.state; };
  const partner = async (who: string, friend: string, on = true) => (await import('../partners')).setPartner(who, friend, on);
  it('takes a question and a yes, and then both see each other’s days', async () => {
    await befriend('maya', 'sam');
    await partner('maya', 'sam');
    await partner('maya', 'sam');
    expect([await state('maya', 'sam'), await state('sam', 'maya')]).toEqual(['asked', 'asking']);
    expect((await notes('sam')).filter((title) => title.includes('partner'))).toHaveLength(1);
    expect(await partner('sam', 'maya')).toEqual({ message: 'You and Maya are partners now.' });
    expect([await state('maya', 'sam'), await state('sam', 'maya')]).toEqual(['partner', 'partner']);
    await expect(partner('maya', 'lena')).rejects.toMatchObject({ status: 403 });
  });

  it('keeps a no to itself, and does not ring again when they are asked again', async () => {
    await befriend('maya', 'sam');
    await partner('maya', 'sam');
    await partner('sam', 'maya', false);
    expect([await state('maya', 'sam'), await state('sam', 'maya')]).toEqual(['asked', 'none']);
    const before = (await notes('sam')).length;
    await partner('maya', 'sam', false);
    await partner('maya', 'sam');
    expect([await state('sam', 'maya'), (await notes('sam')).length, (await notes('maya')).filter((title) => title.includes('partner'))]).toEqual(['none', before, []]);
    // Whoever said no may still come round.
    await partner('sam', 'maya');
    expect(await state('maya', 'sam')).toBe('partner');
  });

  it('ends without a word and leaves the bracelet as it is', async () => {
    await befriend('maya', 'sam');
    await partner('maya', 'sam');
    await partner('sam', 'maya');
    await (await import('../partners')).setWord('sam', 'maya', 'chai <3');
    await prisma.activityDay.createMany({ data: ['maya', 'sam'].map((userId) => ({ userId, day: today, goal: 3, done: true })) });
    const before = (await notes('sam')).length;
    await partner('maya', 'sam', false);
    expect([await state('maya', 'sam'), await state('sam', 'maya'), (await notes('sam')).length]).toEqual(['none', 'none', before]);
    expect((await profile.loadProfile('maya', 'sam'))!.us).toMatchObject({ days: 1, bracelet: { word: 'CHAI3', beads: [{ day: today, kind: 'dot' }] } });
  });

  it('offers a hello to whoever is missing, once a week', async () => {
    const { loadToday } = await import('../today');
    await befriend('maya', 'sam');
    await prisma.socialProfile.update({ where: { userId: 'sam' }, data: { seenAt: new Date(Date.now() - 8 * 86_400_000), lastDoneDay: addDays(today, -9) } });
    const [sam] = (await loadToday('maya', 'UTC')).friends;
    expect(sam).toMatchObject({ away: 8, lines: expect.arrayContaining([expect.any(String)]) });
    await (await import('../actions')).act('maya', { action: 'nudge', userId: 'sam', line: sam.lines[0] });
    expect((await loadToday('maya', 'UTC')).friends[0]).toMatchObject({ nudged: true, lines: [] });
  });

  it('keeps what the page brought up for other devices, and takes no nonsense', async () => {
    const { loadToday } = await import('../today');
    const at = Date.now() - 60_000;
    await loadToday('maya', 'UTC', JSON.stringify({ said: { missing: { at, no: 1, w: 0 } }, grade: 2, hack: '<b>' }));
    expect((await loadToday('maya', 'UTC', 'not json')).me.memory).toMatchObject({ said: { missing: { at, no: 1, w: 0 } }, grade: 2 });
    expect(JSON.stringify(await prisma.socialProfile.findUnique({ where: { userId: 'maya' } }))).not.toContain('<b>');
  });
});

describe('XP and grades', () => {
  const xp = async (userId: string) => (await prisma.socialProfile.findUniqueOrThrow({ where: { userId } })).xp;
  const learn = async (userId: string, pieces: number) => (await import('../activity')).recordLearning({ userId, timeZone: 'UTC', pieces, seconds: 0 });
  it('gives a day its worth once, however it is reached, and doubles only the first three of a week', async () => {
    await learn('maya', 1);
    expect(await xp('maya')).toBe(1);
    await learn('maya', 2);
    expect(await xp('maya')).toBe(23);
    await learn('maya', 9);
    expect(await xp('maya')).toBe(26);
    const monday = mondayOf(today);
    await prisma.activityDay.createMany({ data: Array.from({ length: 7 }, (_, index) => addDays(monday, index)).filter((day) => day !== today).slice(0, 3).map((day) => ({ userId: 'sam', day, goal: 3, done: true })) });
    await learn('sam', 3);
    expect(await xp('sam')).toBe(13);
  });

  it('counts a high five once a day for both, tells of a new grade once, and lets a big moment be cheered again', async () => {
    const { act: social } = await import('../actions');
    await befriend('maya', 'sam');
    await prisma.socialProfile.update({ where: { userId: 'sam' }, data: { xp: 249 } });
    await learn('sam', 3);
    const grades = () => prisma.socialEvent.findMany({ where: { userId: 'sam', kind: 'GRADE' } });
    expect((await grades()).map(({ data }) => data)).toEqual([{ grade: 3 }]);
    const cheer = () => social('maya', { action: 'cheer', userId: 'sam' });
    await cheer();
    await cheer();
    expect([await xp('sam'), await xp('maya'), await prisma.nudge.count({ where: { kind: 'CHEER' } })]).toEqual([274, 2, 1]);
    const told = async () => (await notes('sam')).filter((title) => title.includes('cheering')).length;
    expect(await told()).toBe(1);
    await prisma.socialEvent.create({ data: { userId: 'sam', kind: 'FINISHED', key: 'x', data: { cohortId: 'c' }, createdAt: new Date(Date.now() + 5) } });
    await new Promise((resolve) => { setTimeout(resolve, 10); });
    await cheer();
    await cheer();
    expect([await told(), await xp('maya'), (await grades()).length]).toEqual([2, 2, 1]);
  });

  it('is hidden with the badges, on every page and in the feed', async () => {
    const { loadToday } = await import('../today');
    const { loadFeed } = await import('../feed');
    await befriend('maya', 'sam');
    await prisma.socialProfile.update({ where: { userId: 'sam' }, data: { xp: 900 } });
    await prisma.socialEvent.create({ data: { userId: 'sam', kind: 'GRADE', key: 'GRADE:4', data: { grade: 4 } } });
    expect([(await profile.loadProfile('maya', 'sam'))!, (await loadToday('maya')).friends[0]].map(({ rank }) => rank?.grade)).toEqual([4, 4]);
    expect((await profile.loadProfile('maya', 'sam'))!.xp).toBeNull();
    expect((await loadFeed('maya')).items[0]).toMatchObject({ words: ['reached grade IV, Good company'], what: [{ kind: 'GRADE', n: 4 }] });
    await profile.saveMySettings('sam', { privacy: { badges: 'me' } });
    expect([(await profile.loadProfile('maya', 'sam'))!, (await loadToday('maya')).friends[0]].map(({ rank }) => rank)).toEqual([null, null]);
    expect((await loadFeed('maya')).items).toEqual([]);
  });

  it('lets a creature wear only what it earned', async () => {
    const { act: social } = await import('../actions');
    const wear = (what: 'cap' | 'ribbon') => social('sam', { action: 'look', look: { shape: 'bean', color: 'teal', wear: what } });
    await expect(wear('cap')).rejects.toMatchObject({ status: 403 });
    await prisma.socialProfile.update({ where: { userId: 'sam' }, data: { xp: 250 } });
    await wear('cap');
    await expect(wear('ribbon')).rejects.toMatchObject({ status: 403 });
    await befriend('maya', 'sam');
    await prisma.friendship.updateMany({ data: { acceptedAt: new Date(Date.now() - 40 * 86_400_000), partnerAt: new Date(), partnerById: 'maya' } });
    await prisma.activityDay.createMany({ data: ['maya', 'sam'].flatMap((userId) => Array.from({ length: 26 }, (_, back) => ({ userId, day: addDays(today, -back), goal: 3, done: true }))) });
    await wear('ribbon');
    // And that was a bracelet: both get their moment and XP, the chat gets one card, however often somebody looks.
    const { closeBracelets } = await import('../closing');
    const before = await xp('sam');
    await closeBracelets('sam');
    await closeBracelets('maya');
    await closeBracelets('sam');
    expect([await xp('sam') - before, await prisma.socialEvent.count({ where: { kind: 'BRACELET' } }), await prisma.message.count({ where: { kind: 'CARD' } })]).toEqual([25, 2, 1]);
  });
});

describe('the feed', () => {
  it('has one line per person and day, from people who show me their days, and pages through all of it', async () => {
    const { loadFeed } = await import('../feed');
    await befriend('maya', 'sam');
    await befriend('maya', 'kai');
    await profile.saveMySettings('kai', { privacy: { days: 'me' } });
    const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000);
    await prisma.socialEvent.createMany({ data: [
      { userId: 'sam', kind: 'STREAK', data: { days: 30 }, createdAt: ago(0.001) }, { userId: 'sam', kind: 'FINISHED', data: { cohortId: 'SECRET' }, createdAt: ago(0.002) },
      { userId: 'kai', kind: 'STREAK', data: { days: 7 }, createdAt: ago(1) }, { userId: 'lena', kind: 'STREAK', data: { days: 7 }, createdAt: ago(1) },
      ...Array.from({ length: 14 }, (_, index) => ({ userId: 'sam', kind: 'STREAK', data: { days: index + 2 }, createdAt: ago((index + 1) * 24) })),
    ].map((event, index) => ({ ...event, key: String(index) })) });
    const first = await loadFeed('maya');
    expect(first.items[0]).toMatchObject({ person: { id: 'sam' }, words: ['made it to 30 days in a row', 'finished a whole course'], cheer: 'yes' });
    expect(JSON.stringify(first)).not.toMatch(/SECRET|kai|lena/);
    const second = await loadFeed('maya', first.next!);
    expect([first.items.length, second.items.length, second.next]).toEqual([12, 3, null]);
    expect(new Set([...first.items, ...second.items].map(({ id }) => id)).size).toBe(15);
  });
});
