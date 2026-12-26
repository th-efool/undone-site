import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import type { GroupToday, Today, TodayPerson } from '@/src/modules/social/shared/cards';
import { COMPANY, OUTFITS, PLACES, owns, placeUnlike, readLook } from '@/src/modules/social/shared/look';
import { nudgeLines } from '@/src/modules/social/shared/nudges';
import { maySee, readPrivacy, type Tie } from '@/src/modules/social/shared/people';
import { CROWD, allOf, belongs, lineUp, listOf } from '@/src/modules/social/shared/photo';
import { addDays, dayIn, daysBetween, hourIn, piecesLeft, streakNow, winBackPrice, type Day } from '@/src/modules/social/shared/rules';
import { OPENS_MS, readyPresents } from './cards';
import { openDay } from './days';
import { tiesOf } from './follows';
import { seedOf } from './load';
import { blockedWith, firstName, personSelect, toPerson, wasHere, wornBy } from './people';
import { isHere } from './sitting';
import { BESIDE, stay } from './together';

const DAY_MS = 86_400_000;
/** Photos of days gone by, and how far back somebody may have been quiet in the oldest of them. */
const ALBUM = 6;
const HISTORY = 14;
const WEEK = 7;
/** Prints of clocks, and how many are shown in all. */
const CLOCKS = 6;
const PRINTS = 8;
const GROUPS = 6;
const FRESH = { timezone: 'UTC', goal: 3, streak: 0, longestStreak: 0, lastDoneDay: null, restores: 0, learningSince: null, seenAt: null, look: null, privacy: null };

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
const capital = (words: string) => words[0].toUpperCase() + words.slice(1);
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en', { weekday: 'long', timeZone: 'UTC' });
const clockTime = (at: Date, timeZone: string) => at.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit', timeZone }).toLowerCase();

/** The front of /social: today's photo, who is at it right now, my groups, and prints of what was. Only friends are in it. */
export async function loadToday(userId: string, timeZone?: string): Promise<Today> {
  const now = new Date();
  const [{ profile, today, day }, self, links, blocked] = await Promise.all([
    prisma.$transaction((tx) => openDay(tx, userId, timeZone)),
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { ...personSelect, email: true } }),
    prisma.friendship.findMany({ where: { acceptedAt: { not: null }, OR: [{ lowId: userId }, { highId: userId }] }, orderBy: { createdAt: 'asc' }, include: { low: { select: personSelect }, high: { select: personSelect } } }),
    blockedWith(userId),
    wasHere(userId),
    readyPresents(userId, new Date(now.getTime() - OPENS_MS)),
  ]);
  const friends = links.map((link) => ({ since: link.acceptedAt!, user: link.lowId === userId ? link.high : link.low })).filter(({ user }) => !blocked.has(user.id));
  const friendIds = friends.map(({ user }) => user.id);
  const everybody = [userId, ...friendIds];

  const [profiles, days, sent, promises, parcels, gifts, moments, clocks, groups, seats] = await Promise.all([
    prisma.socialProfile.findMany({ where: { userId: { in: friendIds } } }),
    prisma.activityDay.findMany({ where: { userId: { in: everybody }, day: { gte: addDays(today, -HISTORY) } } }),
    prisma.nudge.findMany({ where: { fromId: userId, createdAt: { gt: new Date(now.getTime() - 2 * DAY_MS) } }, select: { toId: true, day: true, kind: true, excuse: true } }),
    prisma.pledgeMember.findMany({
      where: { userId: { not: userId }, pledge: { status: 'ACTIVE', endsAt: { gt: now }, members: { some: { userId } } } }, orderBy: { pledge: { createdAt: 'desc' } }, select: { userId: true, lastDay: true },
    }),
    // What friends picked for somebody to wear around today.
    prisma.parcel.findMany({ where: { kind: 'OUTFIT', toId: { in: everybody }, day: { gte: addDays(today, -1), lte: addDays(today, 1) } }, orderBy: { createdAt: 'desc' }, select: { toId: true, day: true, item: true, fromId: true } }),
    prisma.parcel.findMany({ where: { toId: userId, OR: [{ kind: 'OUTFIT' }, { kind: 'LEFT', openedAt: { not: null } }] }, distinct: ['item'], select: { item: true } }),
    prisma.socialEvent.findMany({ where: { userId }, distinct: ['kind'], select: { kind: true } }),
    prisma.together.findMany({
      where: { closedAt: { not: null }, endsAt: { gt: new Date(now.getTime() - HISTORY * DAY_MS) }, AND: [{ seats: { some: { userId } } }, { seats: { some: { userId: { not: userId } } } }] },
      orderBy: { endsAt: 'desc' }, take: CLOCKS * 2, include: { seats: { orderBy: { joinedAt: 'asc' }, include: { user: { select: { ...personSelect, socialProfile: { select: { look: true } } } } } } },
    }),
    groupPhotos(userId, { kind: 'GROUP' }, now),
    // Only rooms anybody can find. A private one stays private.
    prisma.roomLease.findMany({ where: { userId: { in: everybody }, expiresAt: { gt: now }, room: { status: 'OPEN', listing: 'LISTED', slug: { not: null } } }, select: { userId: true, tabId: true, room: { select: { slug: true, title: true } } } }),
  ]);

  const saved = new Map(profiles.map((row) => [row.userId, row]));
  const dayOf = new Map(days.map((row) => [`${row.userId}:${row.day}`, row]));
  /** Being friends is not enough: some keep their days to themselves, and then they are in no photo of days. */
  const shown = friendIds.filter((id) => maySee('friends', readPrivacy(saved.get(id)?.privacy).days));
  const doneDays = (id: string) => days.filter((row) => row.userId === id && row.done).map((row) => row.day);
  const standing = (id: string) => {
    const own = id === userId ? profile : saved.get(id) ?? FRESH;
    const theirs = dayIn(own.timezone, now);
    const stored = dayOf.get(`${id}:${theirs}`);
    const row: Day = id === userId ? day : stored ?? { pieces: 0, seconds: 0, goal: own.goal, done: false };
    const seen = id === userId || maySee('friends', readPrivacy(own.privacy).here);
    const seat = seen ? seats.find((one) => one.userId === id && !one.tabId.startsWith('guest:')) : undefined;
    const room = seat ? { slug: seat.room.slug!, title: seat.room.title } : null;
    const here = seen && (!!room || isHere(own, now));
    return {
      id, own, theirs, day: row, room, here, now: here, done: row.done, doneAt: row.done ? stored?.doneAt ?? null : null, streak: streakNow(own, theirs),
      look: wornBy(id, own.look, parcels.find((parcel) => parcel.toId === id && parcel.day === theirs)?.item),
    };
  };
  const since = new Map(friends.map(({ since: at, user }) => [user.id, dayIn(saved.get(user.id)?.timezone ?? 'UTC', at)]));
  const me = standing(userId);
  const others = shown.map(standing).map((one) => ({ ...one, inFrame: one.now || belongs(one.theirs, doneDays(one.id), since.get(one.id)!) }));
  const crowd = lineUp(me, others, promises.find((row) => others.some(({ id, inFrame }) => inFrame && id === row.userId))?.userId ?? null);
  const missing = crowd.filter(({ done }) => !done);
  const people = new Map([self, ...friends.map(({ user }) => user)].map((user) => [user.id, toPerson(user)]));

  const inPhoto = (one: typeof me): TodayPerson => {
    const { id, own, theirs, room } = one;
    const mine = id === userId;
    const person = people.get(id)!;
    const had = (kind: string) => sent.find((nudge) => nudge.toId === id && nudge.day === theirs && nudge.kind === kind);
    const away = own.lastDoneDay ? daysBetween(own.lastDoneDay, theirs) : null;
    const excuse = had('NUDGE')?.excuse ?? null;
    const left = piecesLeft(one.day);
    return {
      ...person, look: one.look, streak: one.streak, in: one.done, inAt: one.doneAt?.toISOString() ?? null, here: one.here, excuse, room,
      nudged: !!had('NUDGE'), cheered: !!had('CHEER'),
      line: room ? `studying in ${room.title}`
        : one.done ? (one.doneAt ? `in at ${clockTime(one.doneAt, profile.timezone)}` : 'in')
          : excuse ? `“${excuse}”`
            : mine && one.day.pieces > 0 ? `${left} more and you’re in`
              : !mine && !crowd.some((stands) => stands.id === id) && away !== null && away > 1 ? `not here for ${away} days` : 'not yet',
      lines: mine || one.done || had('NUDGE') ? [] : nudgeLines({
        streak: one.streak, away: away ?? 0, left, hour: hourIn(own.timezone, now), senderDone: day.done, last: crowd.length > 2 && missing.length === 1 && missing[0].id === id,
        pledge: promises.some((row) => row.userId === id && row.lastDay !== theirs),
      }, person.name, seedOf(userId, id, theirs)),
    };
  };

  const callMe = (id: string) => (id === userId ? 'You' : people.get(id)!.name);
  const dayPrints = Array.from({ length: ALBUM }, (_, index) => addDays(today, -1 - index)).flatMap((past): Today['prints'] => {
    const around = [userId, ...shown.filter((id) => belongs(past, doneDays(id), since.get(id)!))];
    const there = around.filter((id) => dayOf.get(`${id}:${past}`)?.done);
    if (!there.length) return [];
    const lookThen = (id: string) => readLook(dayOf.get(`${id}:${past}`)?.look ?? saved.get(id)?.look ?? (id === userId ? profile.look : null), id);
    const all = around.length > 1 && there.length === around.length;
    return [{
      id: `day:${past}`, day: past, title: past === addDays(today, -1) ? 'Yesterday' : weekday(past), place: lookThen(userId).place, all,
      line: all ? `${capital(allOf(there.length))} of you` : there.length === 1 && there[0] === userId ? 'Just you' : `${there[0] === userId ? '' : 'Without you: '}${listOf(there.map(callMe))}`,
      people: there.slice(0, CROWD).map((id) => ({ id, name: callMe(id), look: lookThen(id) })),
    }];
  });
  const clockPrints = clocks.flatMap((clock): Today['prints'] => {
    const stayed = clock.seats.filter((seat) => stay(clock.endsAt, seat) >= BESIDE);
    if (stayed.length < 2 || !stayed.some((seat) => seat.userId === userId) || stayed.some((seat) => blocked.has(seat.userId))) return [];
    const past = dayIn(profile.timezone, clock.endsAt);
    const there = [...stayed].sort((a, b) => Number(b.userId === userId) - Number(a.userId === userId))
      .map(({ user }) => ({ id: user.id, name: user.id === userId ? 'You' : firstName(user), look: readLook(user.socialProfile?.look, user.id) }));
    return [{
      id: `clock:${clock.id}`, day: past, title: listOf(there.map(({ name }) => name)), place: (there.find(({ id }) => id === clock.hostId) ?? there[0]).look.place, people: there, all: stayed.length === clock.seats.length,
      line: `${clock.minutes} minutes ${past === today ? 'today' : past === addDays(today, -1) ? 'yesterday' : `on ${weekday(past)}`}`,
    }];
  }).slice(0, CLOCKS);

  const price = winBackPrice(profile);
  const picker = parcels.find((parcel) => parcel.toId === userId && parcel.day === today)?.fromId;
  const earned = { longestStreak: profile.longestStreak, friends: friendIds.length, moments: new Set(moments.map(({ kind }) => kind)), gifts: new Set(gifts.flatMap(({ item }) => item ?? [])) };
  return {
    people: crowd.map(inPhoto), outside: others.filter((one) => !crowd.some(({ id }) => id === one.id)).map(inPhoto), place: me.look.place,
    // Me and at least two others, otherwise it is no photo.
    groups: groups.filter((group) => group.people.length > 2),
    prints: [...clockPrints, ...dayPrints].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0)).slice(0, PRINTS),
    me: {
      id: userId, streak: me.streak, longest: profile.longestStreak, goal: day.goal, left: piecesLeft(day), done: day.done, guest: isSharedGuestAccount(self), code: isSharedGuestAccount(self) ? '' : profile.friendCode,
      dressed: profile.look !== null, owned: [...OUTFITS, ...COMPANY, ...PLACES].filter((item) => owns(item, earned)), own: readLook(profile.look, userId),
      pickedBy: (picker && people.get(picker)?.name) ?? null, restores: profile.restores, extra: profile.extra,
      week: Array.from({ length: WEEK }, (_, index) => {
        const past = dayOf.get(`${userId}:${addDays(today, index - WEEK + 1)}`);
        return past?.done ? 'done' : past?.restored ? 'kept' : 'off';
      }),
      lost: profile.lostOn === today ? { streak: profile.lostStreak, piecesLeft: Math.max(1, day.goal * 2 - day.pieces), covered: price === 0,
        // Gems are only mentioned to somebody who has enough of them.
        gems: price > 0 && profile.gems >= price ? { price, saved: profile.gems } : null } : null,
    },
  };
}

/** Today's photo of my chats: me, and whoever shows me their days. Everybody else is only counted. */
async function groupPhotos(userId: string, where: Prisma.ConversationWhereInput, now = new Date()): Promise<GroupToday[]> {
  const chats = await prisma.conversation.findMany({
    where: { ...where, participants: { some: { userId, leftAt: null } } }, orderBy: { channel: { updatedAt: 'desc' } }, take: GROUPS,
    select: {
      kind: true, title: true, channel: { select: { id: true } },
      participants: { orderBy: { joinedAt: 'asc' }, select: { leftAt: true, user: { select: { ...personSelect, socialProfile: { select: { timezone: true, look: true, privacy: true } } } } } },
    },
  });
  // Deleting a chat for myself does not take me out of the photo of the two of us.
  const crowds = chats.map(({ kind, participants }) => participants.filter(({ leftAt }) => !leftAt || kind === 'DIRECT').map(({ user }) => user));
  const people = new Map(crowds.flat().map((user) => [user.id, user]));
  const date = now.toISOString().slice(0, 10);
  const [ties, days] = await Promise.all([
    tiesOf(userId, [...people.keys()]),
    prisma.activityDay.findMany({ where: { userId: { in: [...people.keys()] }, done: true, day: { gte: addDays(date, -1), lte: addDays(date, 1) } }, select: { userId: true, day: true, look: true } }),
  ]);
  const shows = (id: string) => {
    const { tie, shut } = ties.get(id)!;
    return !shut && maySee(tie as Tie, readPrivacy(people.get(id)!.socialProfile?.privacy).days);
  };
  const mine = readLook(people.get(userId)?.socialProfile?.look, userId).place;
  return chats.map(({ kind, title, channel }, index): GroupToday => {
    const shown = crowds[index].filter(({ id }) => shows(id)).map((user) => {
      const { timezone = 'UTC', look = null } = user.socialProfile ?? {};
      const day = days.find((row) => row.userId === user.id && row.day === dayIn(timezone, now));
      return { id: user.id, name: firstName(user), look: readLook(day?.look ?? look, user.id), in: !!day };
    });
    const other = kind === 'DIRECT' && crowds[index].find(({ id }) => id !== userId);
    // Whoever is in goes first when there are more than fit.
    const fit = shown.length <= CROWD ? shown : [...shown].sort((a, b) => Number(b.id === userId) - Number(a.id === userId) || Number(b.in) - Number(a.in)).slice(0, CROWD);
    return {
      chatId: channel!.id, title: other ? firstName(other) : title ?? 'Group',
      // A place of its own, always the same one, and not the one I stand in on Today.
      place: placeUnlike(mine, [mine], seedOf(channel!.id)),
      people: fit, others: crowds[index].length - fit.length, in: shown.filter((one) => one.in).length, total: crowds[index].length,
    };
  });
}

/** The photo of one chat, for its panel. Null when it is not mine. */
export const loadGroupToday = async (userId: string, chatId: string): Promise<GroupToday | null> => (await groupPhotos(userId, { channel: { id: chatId } }))[0] ?? null;
