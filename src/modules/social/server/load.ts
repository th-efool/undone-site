import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import type { BodyDoubling, Feat, Friend, GemOffer, MomentKind, Neighbour, Person, PledgeCard } from '@/src/modules/social/shared/contracts';
import { nudgeLines } from '@/src/modules/social/shared/nudges';
import { addDays, dayIn, daysBetween, goalShare, hourIn, piecesLeft, settle, streakNow, winBackPrice, type Day, type Keep } from '@/src/modules/social/shared/rules';
import { openDay } from './activity';
import { blockedWith, personSelect, toPerson } from './people';
import { isHere } from './sitting';

const DAY_MS = 86_400_000;
const WEEK = 7;
const MOMENTS = 60;
const FRESH = {
  timezone: 'UTC', goal: 3, streak: 0, longestStreak: 0, lastDoneDay: null, lostStreak: 0, lostDays: 0, lostOn: null, restores: 0, extra: 0,
  learningSince: null, seenAt: null,
};

/** Same pair, same day, same first line; the next day another one. */
export const seedOf = (...parts: string[]) => [...parts.join(':')].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7);

export const pledgeTitle = (pledge: { kind: string; minutes: number | null; days: number }, cohort: string | null) =>
  pledge.kind === 'COHORT' ? `Finish ${cohort ?? 'a cohort'}` : `${pledge.minutes} minutes a day, ${pledge.days > 7 ? 'for a month' : 'this week'}`;

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
/** Gems are only mentioned to somebody who has enough of them. */
const offer = (saved: number, keep: Pick<Keep, 'lostDays' | 'restores'>): GemOffer | null => {
  const price = winBackPrice(keep);
  return price > 0 && saved >= price ? { price, saved } : null;
};

/** Everything the page shows, in one go. Only friends who both said yes are in it. */
export async function loadBodyDoubling(userId: string, timeZone?: string): Promise<BodyDoubling> {
  const now = new Date();
  const { profile, today, day } = await prisma.$transaction((tx) => openDay(tx, userId, timeZone));
  const blocked = await blockedWith(userId);
  const [self, links] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: personSelect }),
    prisma.friendship.findMany({
      where: { OR: [{ lowId: userId }, { highId: userId }] }, orderBy: { createdAt: 'asc' }, include: { low: { select: personSelect }, high: { select: personSelect } },
    }),
  ]);
  const others = links.map((link) => ({ link, user: link.lowId === userId ? link.high : link.low })).filter(({ user }) => !blocked.has(user.id));
  const friendIds = others.filter(({ link }) => link.acceptedAt).map(({ user }) => user.id);
  const everybody = [userId, ...friendIds];

  const [profiles, days, sent, rooms, pledges, events, notes, finished, cohorts] = await Promise.all([
    prisma.socialProfile.findMany({ where: { userId: { in: friendIds } } }),
    // Two days more than the week, for friends on the other side of the world.
    prisma.activityDay.findMany({ where: { userId: { in: everybody }, day: { gte: addDays(today, -WEEK - 2) } } }),
    prisma.nudge.findMany({ where: { fromId: userId, createdAt: { gt: new Date(now.getTime() - 2 * DAY_MS) } }, select: { toId: true, day: true, kind: true } }),
    prisma.roomLease.findMany({
      where: { userId: { in: friendIds }, expiresAt: { gt: now } }, select: { userId: true, room: { select: { id: true, slug: true, title: true, listing: true, status: true, cohortId: true } } },
    }),
    prisma.pledge.findMany({
      where: { status: { in: ['PROPOSED', 'ACTIVE'] }, members: { some: { userId } }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      orderBy: { createdAt: 'desc' }, include: { members: true, cohort: { select: { title: true } } },
    }),
    prisma.socialEvent.findMany({ where: { userId: { in: everybody }, createdAt: { gt: new Date(now.getTime() - 30 * DAY_MS) } }, orderBy: { createdAt: 'desc' }, take: MOMENTS }),
    // Requests and shared goals have cards of their own on the page.
    prisma.notification.findMany({
      where: { userId, scopeType: 'social', isRead: false, type: { notIn: ['friend_request', 'pledge'] } }, orderBy: { createdAt: 'desc' }, take: 3, include: { actor: { select: personSelect } },
    }),
    prisma.socialEvent.groupBy({ by: ['userId'], where: { userId: { in: friendIds }, kind: 'FINISHED' }, _count: true }),
    prisma.cohort.findMany({
      where: { isPublished: true, members: { some: { userId } } }, orderBy: { publishedAt: 'desc' }, take: 20,
      select: { id: true, title: true, visibility: true, members: { where: { userId: { in: friendIds } }, select: { userId: true } } },
    }),
  ]);

  const users = new Map([...others.map(({ user }) => user), self].map((user) => [user.id, toPerson(user)]));
  const kept = new Map<string, typeof profile | typeof FRESH>([[userId, profile], ...profiles.map((row) => [row.userId, row] as const)]);
  const keptOf = (id: string) => kept.get(id) ?? FRESH;
  const dayOf = new Map(days.map((row) => [`${row.userId}:${row.day}`, row]));
  const moments = readMoments(events, users, userId);

  const neighbour = (id: string): Neighbour & { theirs: string; day: Day; hour: number } => {
    const own = keptOf(id);
    const theirs = dayIn(own.timezone, now);
    const row: Day = dayOf.get(`${id}:${theirs}`) ?? { pieces: 0, seconds: 0, goal: own.goal, done: false };
    const room = rooms.find((lease) => lease.userId === id)?.room;
    return {
      ...users.get(id)!,
      theirs, day: row, hour: hourIn(own.timezone, now),
      streak: streakNow(own, theirs), longestStreak: own.longestStreak, done: row.done,
      now: isHere(own, now) ? { since: own.learningSince!.toISOString() } : null,
      studyRoom: room && room.listing === 'LISTED' && room.status === 'OPEN' && !room.cohortId ? { id: room.slug ?? room.id, title: room.title } : null,
      pieces: row.pieces, goal: row.goal, share: row.done ? 1 : goalShare(row),
      away: own.lastDoneDay ? daysBetween(own.lastDoneDay, theirs) : null,
      week: Array.from({ length: WEEK }, (_, index) => {
        const past = dayOf.get(`${id}:${addDays(theirs, index - WEEK + 1)}`);
        return past?.done ? 'done' : past?.restored ? 'kept' : 'off';
      }),
      lately: moments.filter((moment) => moment.userId === id).slice(0, 3).map(({ number, text, at }) => ({ text: number ? `${number} ${text}` : text, at })),
    };
  };
  /** Without what only the server needs. */
  const strip = (who: ReturnType<typeof neighbour>): Neighbour => ({ ...who, theirs: undefined, day: undefined, hour: undefined }) as Neighbour;

  const pledgeCards = pledges.flatMap((pledge): PledgeCard[] => {
    const other = pledge.members.find((member) => member.userId !== userId);
    const mine = pledge.members.find((member) => member.userId === userId);
    if (!other || !mine || !friendIds.includes(other.userId)) return [];
    const side = (member: typeof mine) => ({
      person: users.get(member.userId)!, done: member.done, target: member.target, todayDone: member.lastDay === dayIn(keptOf(member.userId).timezone, now),
    });
    return [{
      id: pledge.id, kind: pledge.kind as PledgeCard['kind'], title: pledgeTitle(pledge, pledge.cohort?.title ?? null), status: pledge.status as PledgeCard['status'],
      mine: pledge.createdBy === userId,
      daysLeft: pledge.endsAt ? Math.max(1, Math.ceil((pledge.endsAt.getTime() - now.getTime()) / DAY_MS)) : pledge.days,
      me: side(mine), friend: side(other),
    }];
  });

  const friends = friendIds.map((id): Friend => {
    const them = neighbour(id);
    const had = (kind: string) => sent.some((nudge) => nudge.toId === id && nudge.day === them.theirs && nudge.kind === kind);
    const nudged = had('NUDGE');
    const lines = them.done || nudged ? [] : nudgeLines({
      streak: them.streak, away: them.away ?? 0, left: piecesLeft(them.day), hour: them.hour, senderDone: day.done,
      pledge: pledgeCards.some((card) => card.status === 'ACTIVE' && card.friend.person.id === id && !card.friend.todayDone),
    }, them.name, seedOf(userId, id, them.theirs));
    // They may not have opened the site since it broke, so it is worked out here.
    const settled = settle(keptOf(id), them.theirs).keep;
    const lost = settled.lostOn === them.theirs;
    const minutes = Math.round(them.day.seconds / 60);
    return {
      ...strip(them), nudged, cheered: had('CHEER'), lines, finished: finished.find((row) => row.userId === id)?._count ?? 0,
      today: minutes > 0 ? `${plural(minutes, 'minute')} today` : them.done ? 'Done for today' : them.pieces > 0 ? 'Started today' : lost ? `Missed a day after ${settled.lostStreak} in a row` : them.away !== null && them.away > 1 ? `Not here for ${them.away} days` : 'Not here yet today',
      lost: lost ? { streak: settled.lostStreak, gems: offer(profile.gems, settled) } : null,
    };
  });

  const seen = new Set<string>();
  const feats = moments.flatMap(({ userId: who, id, number, text, at }): Feat[] => {
    if (seen.has(who) || !users.has(who)) return [];
    seen.add(who);
    return [{ id, person: users.get(who)!, mine: who === userId, number, text, at }];
  });

  return {
    me: {
      ...strip(neighbour(userId)), restores: profile.restores, extra: profile.extra, code: profile.friendCode, guest: isSharedGuestAccount(self),
      lost: profile.lostOn === today
        ? { streak: profile.lostStreak, piecesLeft: Math.max(1, day.goal * 2 - day.pieces), covered: winBackPrice(profile) === 0, gems: offer(profile.gems, profile) }
        : null,
    },
    // Whoever is learning comes first, then whoever is done, then the longest streaks.
    friends: friends.sort((a, b) => Number(!!b.now) - Number(!!a.now) || Number(b.done) - Number(a.done) || b.streak - a.streak),
    requests: others.filter(({ link }) => !link.acceptedAt).map(({ link, user }) => ({ id: link.id, person: toPerson(user), incoming: link.requesterId !== userId, guest: isSharedGuestAccount(user) })),
    pledges: pledgeCards,
    feats,
    notes: notes.filter(({ actorId }) => !actorId || !blocked.has(actorId)).map((note) => ({
      id: note.id, type: note.type, title: note.title, body: note.body, at: note.createdAt.toISOString(), href: note.type === 'cohort_invite' ? note.entityId : null,
      person: note.actor && toPerson(note.actor),
    })),
    cohorts: cohorts.map((cohort) => ({ id: cohort.id, title: cohort.title, open: cohort.visibility === 'PUBLIC', members: cohort.members.map((member) => member.userId) })),
  };
}

type EventRow = { id: string; userId: string; kind: string; data: unknown; createdAt: Date };
interface Moment { id: string; userId: string; number: number | null; text: string; at: string }

/** What people pulled off, in words. Never which cohort or lesson it was about. */
const readMoments = (events: EventRow[], users: Map<string, Person>, userId: string): Moment[] => events.flatMap((event): Moment[] => {
  const { days = null, minutes = null, friendId } = event.data as { days?: number; minutes?: number; friendId?: string | null };
  const said: Record<MomentKind, [number: number | null, text: string]> = {
    STREAK: [days, 'days in a row'],
    BIG_DAY: minutes ? [minutes, 'minutes in one day'] : [null, 'Had a huge day'],
    WON_BACK: [days, 'days, lost and won back'],
    FINISHED: [null, `Finished what ${event.userId === userId ? 'you' : 'they'} started`],
    PLEDGE: [null, `Kept a promise with ${friendId === userId ? 'you' : users.get(friendId ?? '')?.name ?? 'a friend'}`],
  };
  const words = said[event.kind as MomentKind];
  return words ? [{ id: event.id, userId: event.userId, number: words[0], text: words[1], at: event.createdAt.toISOString() }] : [];
});

/** Whose link this is, for the page it opens. */
export async function loadFriendInvite(code: string): Promise<Person | null> {
  const profile = await prisma.socialProfile.findUnique({ where: { friendCode: code }, include: { user: { select: personSelect } } });
  return profile && toPerson(profile.user);
}

/** For the dot on the menu and for the push worker. */
export async function loadPulse(userId: string) {
  const where = { userId, scopeType: 'social', isRead: false };
  const [unread, latest] = await Promise.all([
    prisma.notification.count({ where }),
    prisma.notification.findFirst({ where, orderBy: { createdAt: 'desc' }, select: { id: true, title: true, body: true } }),
  ]);
  return { unread, latest };
}
