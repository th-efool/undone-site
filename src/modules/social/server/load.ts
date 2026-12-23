import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import type { BodyDoubling, Feat, Friend, GemOffer, MomentKind, Neighbour, Person, PledgeCard } from '@/src/modules/social/shared/contracts';
import { CLAIMS } from '@/src/modules/social/shared/claims';
import { COMPANY, OUTFITS, PLACES, owns, readLook, type Look } from '@/src/modules/social/shared/look';
import { nudgeLines } from '@/src/modules/social/shared/nudges';
import { belongs } from '@/src/modules/social/shared/photo';
import { addDays, dayIn, daysBetween, goalShare, hourIn, piecesLeft, settle, streakNow, winBackPrice, type Day, type Keep } from '@/src/modules/social/shared/rules';
import { openDay } from './activity';
import { blockedWith, personSelect, toPerson, wornBy } from './people';
import { isHere } from './sitting';

const DAY_MS = 86_400_000;
const WEEK = 7;
const MOMENTS = 60;
/** Photos of days gone by, and how far back somebody may have been quiet in the oldest of them. */
const ALBUM = 6;
const HISTORY = 14;
const PARCEL_DAYS = 20;
/** Something left for a friend opens by itself after this long. */
export const OPENS_MS = DAY_MS;
const FRESH = {
  timezone: 'UTC', goal: 3, streak: 0, longestStreak: 0, lastDoneDay: null, lostStreak: 0, lostDays: 0, lostOn: null, restores: 0, extra: 0,
  learningSince: null, seenAt: null, look: null,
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

  const [profiles, days, sent, rooms, pledges, events, notes, moods, cohorts, parcels, gifts] = await Promise.all([
    prisma.socialProfile.findMany({ where: { userId: { in: friendIds } } }),
    prisma.activityDay.findMany({ where: { userId: { in: everybody }, day: { gte: addDays(today, -HISTORY) } } }),
    // Mine, and everybody's flowers.
    prisma.nudge.findMany({
      where: { createdAt: { gt: new Date(now.getTime() - 2 * DAY_MS) }, OR: [{ fromId: userId }, { kind: 'CHEER', toId: { in: everybody } }] }, select: { fromId: true, toId: true, day: true, kind: true, excuse: true },
    }),
    prisma.roomLease.findMany({
      where: { userId: { in: friendIds }, expiresAt: { gt: now } }, select: { userId: true, room: { select: { id: true, slug: true, title: true, listing: true, status: true, cohortId: true } } },
    }),
    prisma.pledge.findMany({
      where: {
        members: { some: { userId } },
        OR: [
          { status: { in: ['PROPOSED', 'ACTIVE'] }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
          { status: 'KEPT', members: { some: { userId, completedAt: { gt: new Date(now.getTime() - HISTORY * DAY_MS) } } } },
        ],
      },
      orderBy: { createdAt: 'desc' }, include: { members: true, cohort: { select: { title: true } } },
    }),
    prisma.socialEvent.findMany({ where: { userId: { in: everybody }, createdAt: { gt: new Date(now.getTime() - 30 * DAY_MS) } }, orderBy: { createdAt: 'desc' }, take: MOMENTS }),
    // These have cards of their own on the page.
    prisma.notification.findMany({
      where: { userId, scopeType: 'social', isRead: false, type: { notIn: ['friend_request', 'pledge', 'pledge_kept', 'left', 'claim'] } }, orderBy: { createdAt: 'desc' }, take: 3, include: { actor: { select: personSelect } },
    }),
    prisma.socialEvent.groupBy({ by: ['userId', 'kind'], where: { OR: [{ userId }, { userId: { in: friendIds }, kind: 'FINISHED' }] }, _count: true }),
    prisma.cohort.findMany({
      where: { isPublished: true, members: { some: { userId } } }, orderBy: { publishedAt: 'desc' }, take: 20,
      select: { id: true, title: true, visibility: true, members: { where: { userId: { in: friendIds } }, select: { userId: true } } },
    }),
    prisma.parcel.findMany({
      where: { createdAt: { gt: new Date(now.getTime() - PARCEL_DAYS * DAY_MS) }, OR: [{ fromId: userId }, { toId: userId }, { kind: 'OUTFIT', toId: { in: friendIds } }] }, orderBy: { createdAt: 'desc' },
    }),
    prisma.parcel.findMany({ where: { toId: userId, OR: [{ kind: 'OUTFIT' }, { kind: 'LEFT', openedAt: { not: null } }] }, distinct: ['item'], select: { item: true } }),
  ]);

  const users = new Map([...others.map(({ user }) => user), self].map((user) => [user.id, toPerson(user)]));
  const kept = new Map<string, typeof profile | typeof FRESH>([[userId, profile], ...profiles.map((row) => [row.userId, row] as const)]);
  const keptOf = (id: string) => kept.get(id) ?? FRESH;
  const dayOf = new Map(days.map((row) => [`${row.userId}:${row.day}`, row]));
  const moments = readMoments(events, users, userId);

  /** Who chose what somebody wears on a day. */
  const pickedOn = (id: string, onDay: string) => parcels.find((parcel) => parcel.kind === 'OUTFIT' && parcel.toId === id && parcel.day === onDay);

  const neighbour = (id: string): Neighbour & { theirs: string; day: Day; hour: number } => {
    const own = keptOf(id);
    const theirs = dayIn(own.timezone, now);
    const stored = dayOf.get(`${id}:${theirs}`);
    const row: Day = stored ?? { pieces: 0, seconds: 0, goal: own.goal, done: false };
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
      look: wornBy(id, own.look, pickedOn(id, theirs)?.item), doneAt: stored?.done ? stored.doneAt?.toISOString() ?? null : null,
      flowers: sent.some((nudge) => nudge.kind === 'CHEER' && nudge.toId === id && nudge.day === theirs),
      lately: moments.filter((moment) => moment.userId === id).slice(0, 3).map(({ number, text, at }) => ({ text: number ? `${number} ${text}` : text, at })),
    };
  };
  /** Without what only the server needs. */
  const strip = (who: ReturnType<typeof neighbour>): Neighbour => ({ ...who, theirs: undefined, day: undefined, hour: undefined }) as Neighbour;

  const pledgeCards = pledges.filter(({ status }) => status !== 'KEPT').flatMap((pledge): PledgeCard[] => {
    const other = pledge.members.find((member) => member.userId !== userId);
    const mine = pledge.members.find((member) => member.userId === userId);
    if (!other || !mine || !friendIds.includes(other.userId)) return [];
    const side = (member: typeof mine) => ({
      person: users.get(member.userId)!, done: member.done, target: member.target, todayDone: member.lastDay === dayIn(keptOf(member.userId).timezone, now),
    });
    return [{
      id: pledge.id, kind: pledge.kind as PledgeCard['kind'], title: pledgeTitle(pledge, pledge.cohort?.title ?? null), status: pledge.status as PledgeCard['status'],
      mine: pledge.createdBy === userId, days: pledge.days,
      daysLeft: pledge.endsAt ? Math.max(1, Math.ceil((pledge.endsAt.getTime() - now.getTime()) / DAY_MS)) : pledge.days,
      me: side(mine), friend: side(other),
    }];
  });

  const doneDays = (id: string) => days.filter((row) => row.userId === id && row.done).map((row) => row.day);
  const since = new Map(others.map(({ link, user }) => [user.id, dayIn(keptOf(user.id).timezone, link.acceptedAt ?? now)]));
  const inside = new Set(friendIds.filter((id) => isHere(keptOf(id), now) || belongs(dayIn(keptOf(id).timezone, now), doneDays(id), since.get(id)!)));
  const isDoneToday = (id: string) => !!dayOf.get(`${id}:${dayIn(keptOf(id).timezone, now)}`)?.done;
  const missing = [userId, ...inside].filter((id) => !isDoneToday(id));

  const friends = friendIds.map((id): Friend => {
    const them = neighbour(id);
    const mineToday = (kind: string) => parcels.some((parcel) => parcel.fromId === userId && parcel.toId === id && parcel.kind === kind && parcel.key === them.theirs);
    const had = (kind: string) => sent.some((nudge) => nudge.fromId === userId && nudge.toId === id && nudge.day === them.theirs && nudge.kind === kind);
    const nudged = had('NUDGE');
    const lines = them.done || nudged ? [] : nudgeLines({
      streak: them.streak, away: them.away ?? 0, left: piecesLeft(them.day), hour: them.hour, senderDone: day.done, last: inside.size > 1 && missing.length === 1 && missing[0] === id,
      pledge: pledgeCards.some((card) => card.status === 'ACTIVE' && card.friend.person.id === id && !card.friend.todayDone),
    }, them.name, seedOf(userId, id, them.theirs));
    // They may not have opened the site since it broke, so it is worked out here.
    const settled = settle(keptOf(id), them.theirs).keep;
    const lost = settled.lostOn === them.theirs;
    const minutes = Math.round(them.day.seconds / 60);
    return {
      ...strip(them), nudged, cheered: had('CHEER'), lines, finished: moods.find((row) => row.userId === id && row.kind === 'FINISHED')?._count ?? 0,
      inFrame: inside.has(id), left: mineToday('LEFT'), teased: mineToday('CLAIM'),
      excuse: sent.find((nudge) => nudge.fromId === userId && nudge.toId === id && nudge.day === them.theirs && nudge.excuse)?.excuse ?? null,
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

  const fromFriend = (kind: string) => parcels.filter((parcel) => parcel.kind === kind && parcel.toId === userId && friendIds.includes(parcel.fromId)).reverse();
  /** Opened today, or still to open. */
  const current = ({ openedAt }: { openedAt: Date | null }) => !openedAt || dayIn(profile.timezone, openedAt) === today;
  const picker = pickedOn(userId, today);
  const earned = {
    longestStreak: profile.longestStreak, friends: friendIds.length,
    moments: new Set(moods.filter((row) => row.userId === userId).map(({ kind }) => kind)), gifts: new Set(gifts.flatMap(({ item }) => item ?? [])),
  };

  /** Days that are over, for as long as somebody was in: everybody as they looked then. */
  const album = Array.from({ length: ALBUM }, (_, index) => addDays(today, -1 - index)).flatMap((past) => {
    const crowd = [userId, ...friendIds.filter((id) => belongs(past, doneDays(id), since.get(id)!))];
    const here = crowd.filter((id) => dayOf.get(`${id}:${past}`)?.done);
    if (!here.length) return [];
    const lookThen = (id: string) => readLook(dayOf.get(`${id}:${past}`)?.look ?? keptOf(id).look, id);
    return [{
      day: past, place: lookThen(userId).place, all: crowd.length > 1 && here.length === crowd.length,
      people: here.map((id) => ({ id, name: id === userId ? 'You' : users.get(id)!.name, look: lookThen(id) })),
    }];
  });

  return {
    me: {
      ...strip(neighbour(userId)),
      own: readLook(profile.look, userId), dressed: profile.look !== null, pickedBy: picker ? users.get(picker.fromId) ?? null : null,
      owned: [...OUTFITS, ...COMPANY, ...PLACES].filter((item) => owns(item, earned)), restores: profile.restores, extra: profile.extra, code: profile.friendCode, guest: isSharedGuestAccount(self),
      lost: profile.lostOn === today
        ? { streak: profile.lostStreak, piecesLeft: Math.max(1, day.goal * 2 - day.pieces), covered: winBackPrice(profile) === 0, gems: offer(profile.gems, profile) }
        : null,
    },
    friends,
    requests: others.filter(({ link }) => !link.acceptedAt).map(({ link, user }) => ({ id: link.id, person: toPerson(user), incoming: link.requesterId !== userId, guest: isSharedGuestAccount(user) })),
    pledges: pledgeCards,
    left: fromFriend('LEFT').filter(current).map((parcel) => ({
      id: parcel.id, person: users.get(parcel.fromId)!, ready: day.done || now.getTime() - parcel.createdAt.getTime() >= OPENS_MS,
      opened: parcel.openedAt ? { item: COMPANY.find((item) => item === parcel.item) ?? null, text: parcel.text ?? '' } : null,
    })),
    claims: fromFriend('CLAIM').filter(current).flatMap((parcel) => {
      const claim = CLAIMS[Number(parcel.item)];
      return claim ? [{ id: parcel.id, person: users.get(parcel.fromId)!, text: claim.text, result: parcel.openedAt ? { right: !!parcel.right, truth: claim.truth, why: claim.why } : null }] : [];
    }),
    treats: pledges.filter(({ status }) => status === 'KEPT').flatMap((pledge) => {
      const other = pledge.members.find((member) => member.userId !== userId);
      const given = parcels.some((parcel) => parcel.kind === 'OUTFIT' && parcel.fromId === userId && parcel.key === pledge.id);
      return other && !given && friendIds.includes(other.userId) ? [{ pledgeId: pledge.id, person: users.get(other.userId)! }] : [];
    }),
    album,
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
export async function loadFriendInvite(code: string): Promise<(Person & { look: Look }) | null> {
  const profile = await prisma.socialProfile.findUnique({ where: { friendCode: code }, include: { user: { select: personSelect } } });
  return profile && { ...toPerson(profile.user), look: readLook(profile.look, profile.userId) };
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
