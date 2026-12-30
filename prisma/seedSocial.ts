// The people and body doubling of the dev people: who follows whom, what they show, badges, streaks, who is learning now, what they pulled off, a shared goal kept and one asked.
// Written afresh on every run, because streaks are about today. Touches the given users only.
import { prisma } from '../src/server/infrastructure/db/postgres/client';
import type { SocialCard } from '../src/modules/social/shared/cards';
import { CLAIMS } from '../src/modules/social/shared/claims';
import type { Look } from '../src/modules/social/shared/look';
import { EXCUSES } from '../src/modules/social/shared/nudges';
import type { Privacy } from '../src/modules/social/shared/people';
import { dayIn, addDays } from '../src/modules/social/shared/rules';

const ZONE = 'Asia/Kolkata';
const HOUR = 3_600_000;
const GOAL = 3;
/** `last`: days since the last one that counted; null for never. `now`: here for this many minutes. */
type Evening = { xp: number; streak: number; last: number | null; pieces: number; now?: number; gems?: number; restores?: number; extra?: number };

const EVENINGS: Record<string, Evening> = {
  // The guest did today already; Tom has not.
  guest: { xp: 310, streak: 6, last: 0, pieces: 4, gems: 95, restores: 1, extra: 3 },
  tom: { xp: 262, streak: 6, last: 1, pieces: 1, gems: 135, restores: 1, extra: 2 },
  maya: { xp: 905, streak: 23, last: 0, pieces: 12, now: 12, gems: 210, restores: 2 },
  arjun: { xp: 640, streak: 14, last: 2, pieces: 0, gems: 40 },
  lena: { xp: 420, streak: 11, last: 1, pieces: 2, now: 3, gems: 60, restores: 1 },
  nora: { xp: 90, streak: 0, last: 5, pieces: 0 },
  kai: { xp: 12_300, streak: 41, last: 0, pieces: 9, gems: 380, restores: 2 },
  ines: { xp: 60, streak: 2, last: 0, pieces: 3 },
  sam: { xp: 25, streak: 2, last: 9, pieces: 0 },
};
/** Everybody's creature. */
const LOOKS: Record<string, Look> = {
  guest: { shape: 'round', color: 'blue' }, tom: { shape: 'hill', color: 'green' }, maya: { shape: 'bean', color: 'coral', wear: 'cap' }, arjun: { shape: 'box', color: 'teal' }, lena: { shape: 'ear', color: 'violet', wear: 'glasses' },
  nora: { shape: 'tall', color: 'pink' }, kai: { shape: 'drop', color: 'amber', wear: 'bobble' }, ines: { shape: 'round', color: 'coral' }, sam: { shape: 'bean', color: 'green' },
};
const FRIENDS: [string, string][] = [
  ...['maya', 'arjun', 'lena', 'nora', 'kai', 'ines'].flatMap((key): [string, string][] => [['guest', key], ['tom', key]]),
  // Nobody has seen Sam for a while.
  ['guest', 'sam'], ['tom', 'sam'], ['maya', 'arjun'], ['maya', 'lena'], ['kai', 'lena'], ['kai', 'nora'],
];

/** Whose days they see and who nudge each other. Ines has asked, Nora keeps her days to herself. */
const partnered = (a: string, b: string) => b !== 'ines' && b !== 'nora' && b !== 'sam' && a !== 'kai';
const WORDS: Record<string, string> = { 'guest maya': 'CHAI', 'tom maya': 'CHAI', 'tom kai': 'HONK' };

/** Follows that are not friendships: accepted, or still waiting for a yes. */
const FOLLOWS: [from: string, to: string, accepted: boolean][] = [
  ['arjun', 'kai', true], ['ines', 'kai', true], ['sam', 'lena', true], ['nora', 'arjun', true],
  ['sam', 'maya', false], ['nora', 'maya', false], ['ines', 'lena', false],
];
/** What each of them set up on their page; whatever is missing stays as it comes. `here`: hours since the last sign of life. */
const PAGES: Record<string, { open?: boolean; privacy?: Partial<Privacy>; askMe?: string[]; here?: number; badges?: [key: string, tier: number][] }> = {
  guest: { here: 0 },
  maya: { here: 0, askMe: ['tide tables', 'how to nap anywhere', 'the best bench in Porto'], badges: [['on-a-roll', 1], ['before-the-kettle', 2], ['good-as-my-word', 1], ['pull-up-a-chair', 1], ['still-here', 1]] },
  arjun: { here: 2, askMe: ['sourdough disasters'], privacy: { days: 'friends' }, badges: [['on-a-roll', 1], ['pull-up-a-chair', 1]] },
  lena: { here: 0, askMe: ['why the sky is not purple', 'pigeons'], privacy: { here: 'followers' }, badges: [['on-a-roll', 1], ['same-again', 1], ['worth-a-nudge', 1]] },
  tom: { here: 5, askMe: ['bicycle chains'], badges: [['on-a-roll', 1], ['look-who-it-is', 1]] },
  nora: { here: 30, privacy: { about: 'friends', days: 'me', badges: 'me', people: 'me', here: 'me' }, askMe: ['night buses'] },
  kai: { here: 1, open: true, askMe: ['geese', 'getting up early', 'geese again'], privacy: { days: 'everyone', people: 'everyone' }, badges: [['on-a-roll', 2], ['not-even-sunday', 2], ['left-you-something', 1], ['worth-a-nudge', 2]] },
  ines: { here: 8, askMe: ['tiny kitchens'], privacy: { people: 'friends' }, badges: [['good-as-my-word', 1]] },
  sam: { here: 218 },
};
const EVENINGS_TOGETHER: [string, string, number[]][] = [['maya', 'arjun', [2, 5, 9]], ['maya', 'lena', [1, 3]], ['tom', 'lena', [1, 4, 6]], ['kai', 'lena', [4]]];

/** Something between two friends for their chat, hours ago; `together` learns which message shows it. */
export interface CardLine { who: string; ago: number; text: string; card: SocialCard }

/** Returns the cards for Maya's chats, by the name of the other one. */
export async function seedSocial(ids: Record<string, string>, cohortId: string): Promise<Record<string, CardLine[]>> {
  const people = Object.values(ids);
  const now = Date.now();
  const today = dayIn(ZONE, new Date(now));
  const ago = (hours: number) => new Date(now - hours * HOUR);
  const pair = (a: string, b: string) => (ids[a] < ids[b] ? { lowId: ids[a], highId: ids[b] } : { lowId: ids[b], highId: ids[a] });
  const mine = { userId: { in: people } };

  await prisma.together.deleteMany({ where: { hostId: { in: people } } });
  await prisma.pledge.deleteMany({ where: { members: { some: mine } } });
  await prisma.parcel.deleteMany({ where: { OR: [{ fromId: { in: people } }, { toId: { in: people } }] } });
  await prisma.nudge.deleteMany({ where: { OR: [{ fromId: { in: people } }, { toId: { in: people } }] } });
  await prisma.follow.deleteMany({ where: { followerId: { in: people }, followeeId: { in: people } } });
  await prisma.sideBySide.deleteMany({ where: { lowId: { in: people }, highId: { in: people } } });
  await prisma.userBlock.deleteMany({ where: { blockerId: { in: people }, blockedId: { in: people } } });
  await prisma.friendship.deleteMany({ where: { lowId: { in: people }, highId: { in: people } } });
  await prisma.notification.deleteMany({ where: { ...mine, scopeType: 'social' } });
  for (const table of [prisma.socialEvent, prisma.activityDay, prisma.gemEntry, prisma.badge, prisma.socialProfile] as { deleteMany(args: object): Promise<unknown> }[]) await table.deleteMany({ where: mine });

  for (const [key, { xp, streak, last, pieces, now: on, gems = 0, restores = 0, extra = 0 }] of Object.entries(EVENINGS)) {
    const userId = ids[key];
    const { open = false, privacy = {}, askMe = [], here, badges = [] } = PAGES[key];
    await prisma.socialProfile.create({
      data: {
        userId, look: { ...LOOKS[key] }, timezone: ZONE, friendCode: `dev-${key}`, goal: GOAL, xp, gems, restores, extra, streak, longestStreak: Math.max(streak, 9),
        lastDoneDay: last === null ? null : addDays(today, -last),
        open, privacy, askMe, pinnedBadges: badges.slice(0, 3).map(([badge]) => badge), hereAt: here === undefined ? null : ago(here),
        // Signs of life from the future, so that they are still learning when somebody looks.
        ...(on && { learningSince: new Date(now - on * 60_000), seenAt: new Date(now + 3 * HOUR) }),
        ...(!on && here !== undefined && { seenAt: ago(here) }),
      },
    });
    await prisma.badge.createMany({ data: badges.map(([badge, tier], index) => ({ userId, key: badge, tier, earnedAt: ago(48 + index * 100), seenAt: ago(24) })) });
    if (last === null) continue;
    const days = Array.from({ length: 28 }, (_, back) => ({ back, done: back >= last && back < last + Math.max(streak, 1) })).filter(({ back, done }) => (back ? done : pieces > 0));
    await prisma.activityDay.createMany({
      data: days.map(({ back, done }) => ({ userId, day: addDays(today, -back), goal: GOAL, done, pieces: back ? GOAL : pieces, seconds: (back ? GOAL : pieces) * 200, ...(done && { doneAt: ago(back * 24 + 1 + (key.length % 3)) }) })),
    });
  }

  await prisma.friendship.createMany({ data: FRIENDS.map(([a, b]) => ({
    ...pair(a, b), requesterId: ids[a], acceptedAt: ago(900), ...(partnered(a, b) && { partnerById: ids[a], partnerAskedAt: ago(800), partnerAt: ago(790), word: WORDS[`${a} ${b}`] ?? null }), ...(b === 'ines' && { partnerById: ids.ines, partnerAskedAt: ago(3) }),
  })) });
  // Friends are two people who follow each other: the row above and these two always go together.
  await prisma.follow.createMany({
    data: [
      ...FRIENDS.flatMap(([a, b]) => [[a, b], [b, a]]).map(([from, to]) => ({ followerId: ids[from], followeeId: ids[to], createdAt: ago(900), acceptedAt: ago(900) })),
      ...FOLLOWS.map(([from, to, accepted], index) => ({ followerId: ids[from], followeeId: ids[to], createdAt: ago(20 + index), acceptedAt: accepted ? ago(10 + index) : null })),
    ],
  });
  await prisma.notification.createMany({
    data: FOLLOWS.filter(([, , accepted]) => !accepted).map(([from, to]) => ({
      userId: ids[to], actorId: ids[from], scopeType: 'social', scopeId: 'social', entityId: '/people', type: 'follow_request',
      title: `${from[0].toUpperCase()}${from.slice(1)} wants to follow you`, body: 'Say yes, or be friends right away.',
    })),
  });
  await prisma.sideBySide.createMany({ data: EVENINGS_TOGETHER.flatMap(([a, b, days]) => days.map((back) => ({ ...pair(a, b), day: addDays(today, -back) }))) });
  for (const key of ['guest', 'tom']) {
    const userId = ids[key];
    await prisma.notification.createMany({
      data: [
        { userId, actorId: ids.kai, scopeType: 'social', scopeId: 'social', type: 'nudge', title: 'Kai nudged you', body: 'I did mine and now I’m unbearable about it. Come and join me.' },
      ],
    });
    await prisma.pledge.create({
      data: { createdBy: userId, kind: 'TIME', minutes: 15, days: 7, status: 'ACTIVE', endsAt: ago(-80), members: { create: [{ userId, done: 3, target: 5 }, { userId: ids.arjun, done: 2, target: 5 }] } },
    });
    await prisma.pledge.create({
      data: { createdBy: ids.lena, kind: 'COHORT', cohortId, days: 30, status: 'PROPOSED', members: { create: [{ userId, target: 14 }, { userId: ids.lena, target: 14 }] } },
    });
  }

  // Waiting for both of them: something left, a claim to see through, and a promise that was kept. Before that, outfits friends once picked.
  const parcel = (kind: string, from: string, to: string, key: string, rest: object) => prisma.parcel.create({ data: { kind, fromId: ids[from], toId: ids[to], key, ...rest } });
  await parcel('OUTFIT', 'maya', 'arjun', 'dev', { item: 'diver', day: addDays(today, -30), createdAt: ago(720) });
  await parcel('OUTFIT', 'arjun', 'maya', 'dev', { item: 'cape', day: addDays(today, -30), createdAt: ago(720) });
  for (const key of ['guest', 'tom']) {
    await parcel('LEFT', 'maya', key, today, { item: 'gramophone', text: 'You did it. I knew before you did.' });
    await parcel('CLAIM', 'kai', key, today, { item: '0' });
    await prisma.pledge.create({
      data: { createdBy: ids[key], kind: 'TIME', minutes: 15, days: 7, status: 'KEPT', endsAt: ago(1), members: { create: [{ userId: ids[key], done: 5, target: 5, completedAt: ago(20) }, { userId: ids.ines, done: 5, target: 5, completedAt: ago(20) }] } },
    });
  }

  const moments: [string, string, object, number][] = [
    ['maya', 'BIG_DAY', { minutes: 40 }, 3], ['maya', 'GRADE', { grade: 4 }, 3], ['ines', 'FINISHED', {}, 20], ['arjun', 'STREAK', { days: 14 }, 50], ['tom', 'WON_BACK', { days: 5 }, 30],
    ['lena', 'PLEDGE', { friendId: ids.maya }, 74], ['kai', 'STREAK', { days: 30 }, 264], ['guest', 'STREAK', { days: 3 }, 30],
    ['guest', 'BIG_DAY', { minutes: 55 }, 80], ['nora', 'PLEDGE', { friendId: ids.lena }, 300],
  ];
  for (const [key, kind, data, hours] of moments) {
    await prisma.socialEvent.create({
      data: { userId: ids[key], kind, key: `dev:${kind}`, data, createdAt: ago(hours) },
    });
  }

  // Two clocks that are over, and one that runs now, open to the friends of Kai.
  const clock = (host: string, minutes: number, place: string, start: number, seats: [key: string, doing: string, went?: string][]) => {
    const endsAt = new Date(ago(start).getTime() + minutes * 60_000);
    const over = endsAt.getTime() < now;
    return prisma.together.create({
      data: {
        hostId: ids[host], minutes, place, startedAt: ago(start), endsAt, closedAt: over ? endsAt : null,
        // Signs of life up to the end, so that nobody falls silent while somebody looks.
        seats: { create: seats.map(([key, doing, went], index) => ({ userId: ids[key], doing, went, joinedAt: new Date(ago(start).getTime() + index * 60_000), seenAt: endsAt })) },
      },
      include: { seats: { orderBy: { joinedAt: 'asc' } } },
    });
  };
  const nameOf = (userId: string) => Object.keys(ids).find((key) => ids[key] === userId)!;
  const print = ({ id, minutes, place, startedAt, endsAt, seats }: Awaited<ReturnType<typeof clock>>, who: string, hours: number): CardLine => ({
    who, ago: hours, text: `${minutes} minutes together`, card: {
      card: 'together', id, minutes, place: place as 'beach', startedAt: startedAt.toISOString(), endsAt: endsAt.toISOString(), over: true,
      seats: seats.map(({ userId, doing, went }) => ({ userId, name: nameOf(userId)[0].toUpperCase() + nameOf(userId).slice(1), look: LOOKS[nameOf(userId)], doing, left: false, went: went as 'DONE' })),
    },
  });
  const withArjun = await clock('arjun', 50, 'mountains', 48, [['arjun', 'page 40 to 60', 'NEARLY'], ['maya', 'the washing up', 'DONE']]);
  const withLena = await clock('maya', 25, 'beach', 24, [['maya', 'the drawer with the cables', 'DONE'], ['lena', 'that email', 'DONE']]);
  await clock('kai', 50, 'night', 0.1, [['kai', 'the tax thing'], ['nora', 'socks, all of them']]);

  for (const key of ['guest', 'tom']) await prisma.nudge.create({ data: { kind: 'CHEER', fromId: ids.lena, toId: ids[key], day: addDays(today, -1), createdAt: ago(16), text: 'Look at you, showing up like that.' } });
  const nudge = { text: 'I did mine and now I’m unbearable about it. Come and join me.', excuse: EXCUSES[0] };
  const { id: nudgeId } = await prisma.nudge.create({ data: { fromId: ids.maya, toId: ids.arjun, day: today, createdAt: ago(2), ...nudge } });
  const present = await parcel('LEFT', 'maya', 'lena', today, { item: 'lemon', text: 'For the lentil thing.', createdAt: ago(3) });
  const claim = await parcel('CLAIM', 'lena', 'maya', today, { item: '1', createdAt: ago(2) });
  const promise = await prisma.pledge.create({
    data: { createdBy: ids.arjun, kind: 'TIME', minutes: 15, days: 7, status: 'ACTIVE', endsAt: ago(-96), createdAt: ago(72), members: { create: [{ userId: ids.maya, done: 3, target: 5 }, { userId: ids.arjun, done: 2, target: 5 }] } },
    include: { members: true },
  });
  const title = '15 minutes a day, this week';
  return {
    arjun: [
      { who: 'arjun', ago: 72, text: title, card: { card: 'promise', id: promise.id, title, status: 'ACTIVE', days: 7, endsAt: ago(-96).toISOString(), sides: promise.members.map(({ userId, done, target }) => ({ userId, done, target })) } },
      print(withArjun, 'arjun', 48),
      { who: 'maya', ago: 2, text: nudge.text, card: { card: 'nudge', id: nudgeId, line: nudge.text, answer: nudge.excuse, came: false } },
    ],
    lena: [
      print(withLena, 'maya', 24),
      { who: 'maya', ago: 3, text: 'A present', card: { card: 'present', id: present.id, ready: false, opened: false, item: null, text: null } },
      { who: 'lena', ago: 2, text: CLAIMS[1].text, card: { card: 'claim', id: claim.id, text: CLAIMS[1].text, result: null } },
    ],
  };
}
