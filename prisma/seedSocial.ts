// The body doubling page of the dev people: friendships, streaks, who is learning now, what they pulled off, a shared goal kept and one asked.
// Written afresh on every run, because streaks are about today. Touches the given users only.
import { prisma } from '../src/server/infrastructure/db/postgres/client';
import { dayIn, addDays } from '../src/modules/social/shared/rules';

const ZONE = 'Asia/Kolkata';
const HOUR = 3_600_000;
const GOAL = 3;
/** `last`: days since the last one that counted; null for never. `now`: here for this many minutes. */
type Evening = { streak: number; last: number | null; pieces: number; now?: number; gems?: number; restores?: number; extra?: number };

const EVENINGS: Record<string, Evening> = {
  guest: { streak: 3, last: 1, pieces: 1, gems: 95, restores: 1, extra: 3 },
  tom: { streak: 6, last: 1, pieces: 1, gems: 135, restores: 1, extra: 2 },
  maya: { streak: 23, last: 0, pieces: 12, now: 12, gems: 210, restores: 2 },
  arjun: { streak: 14, last: 2, pieces: 0, gems: 40 },
  lena: { streak: 11, last: 1, pieces: 2, now: 3, gems: 60, restores: 1 },
  nora: { streak: 0, last: 5, pieces: 0 },
  kai: { streak: 41, last: 0, pieces: 9, gems: 380, restores: 2 },
  ines: { streak: 2, last: 0, pieces: 3 },
  sam: { streak: 0, last: null, pieces: 0 },
};
const FRIENDS: [string, string][] = [
  ...['maya', 'arjun', 'lena', 'nora', 'kai', 'ines'].flatMap((key): [string, string][] => [['guest', key], ['tom', key]]),
  ['maya', 'arjun'], ['maya', 'lena'], ['kai', 'lena'],
];

export async function seedSocial(ids: Record<string, string>, cohortId: string) {
  const people = Object.values(ids);
  const now = Date.now();
  const today = dayIn(ZONE, new Date(now));
  const ago = (hours: number) => new Date(now - hours * HOUR);
  const pair = (a: string, b: string) => (ids[a] < ids[b] ? { lowId: ids[a], highId: ids[b] } : { lowId: ids[b], highId: ids[a] });
  const mine = { userId: { in: people } };

  await prisma.pledge.deleteMany({ where: { members: { some: mine } } });
  await prisma.nudge.deleteMany({ where: { OR: [{ fromId: { in: people } }, { toId: { in: people } }] } });
  await prisma.friendship.deleteMany({ where: { lowId: { in: people }, highId: { in: people } } });
  await prisma.notification.deleteMany({ where: { ...mine, scopeType: 'social' } });
  for (const table of [prisma.socialEvent, prisma.activityDay, prisma.gemEntry, prisma.socialProfile] as { deleteMany(args: object): Promise<unknown> }[]) await table.deleteMany({ where: mine });

  for (const [key, { streak, last, pieces, now: on, gems = 0, restores = 0, extra = 0 }] of Object.entries(EVENINGS)) {
    const userId = ids[key];
    await prisma.socialProfile.create({
      data: {
        userId, timezone: ZONE, friendCode: `dev-${key}`, goal: GOAL, gems, restores, extra, streak, longestStreak: Math.max(streak, 9),
        lastDoneDay: last === null ? null : addDays(today, -last),
        // Signs of life from the future, so that they are still learning when somebody looks.
        ...(on && { learningSince: new Date(now - on * 60_000), seenAt: new Date(now + 3 * HOUR) }),
      },
    });
    if (last === null) continue;
    const days = Array.from({ length: 9 }, (_, back) => ({ back, done: back >= last && back < last + Math.max(streak, 1) })).filter(({ back, done }) => (back ? done : pieces > 0));
    await prisma.activityDay.createMany({
      data: days.map(({ back, done }) => ({ userId, day: addDays(today, -back), goal: GOAL, done, pieces: back ? GOAL : pieces, seconds: (back ? GOAL : pieces) * 200 })),
    });
  }

  await prisma.friendship.createMany({ data: FRIENDS.map(([a, b]) => ({ ...pair(a, b), requesterId: ids[a], acceptedAt: ago(900) })) });
  for (const key of ['guest', 'tom']) {
    const userId = ids[key];
    await prisma.friendship.create({ data: { ...pair(key, 'sam'), requesterId: ids.sam } });
    await prisma.notification.createMany({
      data: [
        { userId, actorId: ids.sam, scopeType: 'social', scopeId: 'social', type: 'friend_request', title: 'Sam wants to be friends', body: 'You’d see when the other one is learning.' },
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

  const moments: [string, string, object, number][] = [
    ['maya', 'BIG_DAY', { minutes: 40 }, 3], ['ines', 'FINISHED', {}, 20], ['arjun', 'STREAK', { days: 14 }, 50], ['tom', 'WON_BACK', { days: 5 }, 30],
    ['lena', 'PLEDGE', { friendId: ids.maya }, 74], ['kai', 'STREAK', { days: 30 }, 264], ['guest', 'STREAK', { days: 3 }, 30],
  ];
  for (const [key, kind, data, hours] of moments) {
    await prisma.socialEvent.create({
      data: { userId: ids[key], kind, key: `dev:${kind}`, data, createdAt: ago(hours) },
    });
  }
}
