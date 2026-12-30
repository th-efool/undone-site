import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import type { GroupToday, Today, TodayFriend, TodayPerson } from '@/src/modules/social/shared/cards';
import { rankOf } from '@/src/modules/social/shared/grades';
import { readLook } from '@/src/modules/social/shared/look';
import { memoryFrom, merge, readMemory, sameMemory } from '@/src/modules/social/shared/moments/memory';
import { nudgeLines } from '@/src/modules/social/shared/nudges';
import { helloSince, isMissing, partnerState } from '@/src/modules/social/shared/partners';
import { maySee, readPrivacy, type Tie } from '@/src/modules/social/shared/people';
import { addDays, dayIn, daysBetween, hourIn, minutesLeft, streakNow, winBackPrice, type Day } from '@/src/modules/social/shared/rules';
import { FEW } from '@/src/modules/social/shared/stage';
import { countShared, loadBracelets } from './bracelets';
import { OPENS_MS, pledgeTitle, readyPresents } from './cards';
import { openDay } from './days';
import { tiesOf } from './follows';
import { seedOf } from './load';
import { blockedWith, firstName, personSelect, toPerson, wasHere } from './people';
import { isHere } from './sitting';
import { wearsFor } from './wears';

const DAY_MS = 86_400_000;
const WEEK = 7;
const GROUPS = 6;
/** Somebody missing hears from this many friends in two days, not from everybody at once. */
const HELLOS = 2;
/** So long after it ended, a promise is still worth a word. */
const KEPT_DAYS = 3;
const POKES = 12;
const FRESH = { timezone: 'UTC', xp: 0, goal: 3, streak: 0, longestStreak: 0, lastDoneDay: null, restores: 0, learningSince: null, seenAt: null, hereAt: null, look: null, privacy: null };

/** Written like the times in the chat list beside it. */
const clockTime = (at: Date, timeZone: string) => at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone });

/** The front of /social: me and my partners, the friends around them, and my groups. */
export async function loadToday(userId: string, timeZone?: string, sent: string | null = null): Promise<Today> {
  const now = new Date();
  const [{ profile, today, day }, self, links, blocked] = await Promise.all([
    prisma.$transaction((tx) => openDay(tx, userId, timeZone)),
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { ...personSelect, email: true } }),
    prisma.friendship.findMany({ where: { acceptedAt: { not: null }, OR: [{ lowId: userId }, { highId: userId }] }, orderBy: { createdAt: 'asc' }, include: { low: { select: personSelect }, high: { select: personSelect } } }),
    blockedWith(userId),
    wasHere(userId),
    readyPresents(userId, new Date(now.getTime() - OPENS_MS)),
  ]);
  const friends = links.map((link) => ({ link, state: partnerState(link, userId), user: link.lowId === userId ? link.high : link.low })).filter(({ user }) => !blocked.has(user.id));
  const friendIds = friends.map(({ user }) => user.id);

  const [profiles, days, given, hellos, pledges, toMe, waiting, fresh, wears, groups, seats] = await Promise.all([
    prisma.socialProfile.findMany({ where: { userId: { in: friendIds } } }),
    prisma.activityDay.findMany({ where: { userId: { in: [userId, ...friendIds] }, day: { gte: addDays(today, -WEEK) } } }),
    prisma.nudge.findMany({ where: { fromId: userId, createdAt: { gt: new Date(now.getTime() - (WEEK + 2) * DAY_MS) } }, select: { toId: true, day: true, kind: true, excuse: true } }),
    prisma.nudge.groupBy({ by: ['toId'], where: { toId: { in: friendIds }, fromId: { not: userId }, kind: 'NUDGE', createdAt: { gt: new Date(now.getTime() - 2 * DAY_MS) } }, _count: true }),
    prisma.pledge.findMany({
      where: { members: { some: { userId } }, OR: [{ status: 'ACTIVE', endsAt: { gt: now } }, { status: 'PROPOSED' }, { status: 'KEPT', members: { some: { completedAt: { gt: new Date(now.getTime() - KEPT_DAYS * DAY_MS) } } } }] },
      orderBy: { createdAt: 'desc' }, include: { members: true },
    }),
    prisma.nudge.findMany({ where: { toId: userId, day: { gte: addDays(today, -2) } }, orderBy: { createdAt: 'desc' }, take: POKES }),
    // What friends left opens once my day is done, or by itself after a while.
    prisma.parcel.findMany({ where: { toId: userId, kind: 'LEFT', openedAt: null, ...(!day.done && { createdAt: { lt: new Date(now.getTime() - OPENS_MS) } }) }, select: { id: true, fromId: true } }),
    prisma.badge.findMany({ where: { userId, seenAt: null }, select: { key: true, tier: true } }),
    wearsFor(prisma, userId, profile.xp),
    groupsToday(userId, { kind: 'GROUP' }, now),
    // Only rooms anybody can find. A private one stays private.
    prisma.roomLease.findMany({ where: { userId: { in: [userId, ...friendIds] }, expiresAt: { gt: now }, room: { status: 'OPEN', listing: 'LISTED', slug: { not: null } } }, select: { userId: true, tabId: true, room: { select: { slug: true, title: true } } } }),
  ]);

  const saved = new Map(profiles.map((row) => [row.userId, row]));
  const dayOf = new Map(days.map((row) => [`${row.userId}:${row.day}`, row]));
  /** Being friends is not enough: some keep their days to themselves, and then nothing of them is shown here. */
  const shows = (id: string) => maySee('friends', readPrivacy(saved.get(id)?.privacy).days);
  const standing = (id: string) => {
    const own = id === userId ? profile : saved.get(id) ?? FRESH;
    const theirs = dayIn(own.timezone, now);
    const stored = dayOf.get(`${id}:${theirs}`);
    const row: Day = id === userId ? day : stored ?? { pieces: 0, seconds: 0, goal: own.goal, done: false };
    const seen = id === userId || maySee('friends', readPrivacy(own.privacy).here);
    const seat = seen ? seats.find((one) => one.userId === id && !one.tabId.startsWith('guest:')) : undefined;
    const room = seat ? { slug: seat.room.slug!, title: seat.room.title } : null;
    const last = [own.lastDoneDay, ...[own.hereAt, own.seenAt].map((at) => at && dayIn(own.timezone, at))].flatMap((at) => at ?? []).sort().at(-1);
    const away = seen && id !== userId && last ? daysBetween(last, theirs) : 0;
    return {
      own, theirs, day: row, room, here: seen && (!!room || isHere(own, now)), done: row.done, doneAt: row.done ? stored?.doneAt ?? null : null, streak: streakNow(own, theirs), away: away > 1 ? away : null,
      had: (kind: string) => given.find((nudge) => nudge.toId === id && nudge.day === theirs && nudge.kind === kind),
      look: readLook(own.look, id),
    };
  };
  type Standing = ReturnType<typeof standing>;
  const onStage = friends.filter(({ state, user }) => state === 'partner' && shows(user.id)).sort((a, b) => a.link.partnerAt!.getTime() - b.link.partnerAt!.getTime())
    .map((friend) => ({ ...friend, now: standing(friend.user.id) }));
  const rest = friends.filter(({ user }) => !onStage.some((one) => one.user.id === user.id));
  const [bracelets, shared] = await Promise.all([
    loadBracelets(userId, onStage.map(({ user, link }) => ({ id: user.id, since: link.acceptedAt!, word: link.word })), today, profile.timezone),
    countShared(userId, rest.map(({ user }) => user.id)),
  ]);

  const missing = onStage.filter((one) => !one.now.done);
  const linesFor = ({ id, name }: { id: string; name: string }, one: Standing) => nudgeLines({
    streak: one.streak, away: one.away ?? 0, minutes: minutesLeft(one.day), hour: hourIn(one.own.timezone, now), senderDone: day.done,
    last: day.done && onStage.length > 1 && missing.length === 1 && missing[0].user.id === id, pledge: pledges.some(({ status, members }) => status === 'ACTIVE' && members.some((row) => row.userId === id && row.lastDay !== one.theirs)),
  }, name, seedOf(userId, id, one.theirs));
  const around = (user: (typeof friends)[number]['user'], one: Standing) => ({ ...toPerson(user), look: one.look, rank: user.id === userId || maySee('friends', readPrivacy(one.own.privacy).badges) ? rankOf(one.own.xp) : null, in: one.done, room: one.room, away: one.away, cheered: !!one.had('CHEER') });

  const mine = standing(userId);
  const minutes = minutesLeft(day);
  const people: TodayPerson[] = [
    { ...around(self, mine), streak: mine.streak, inAt: mine.doneAt?.toISOString() ?? null, here: true, excuse: null, nudged: false, lines: [], bracelet: null, line: mine.room ? `studying in ${mine.room.title}` : mine.done ? 'done for today' : `${minutes} minutes left today` },
    ...onStage.map(({ user, now: one }): TodayPerson => {
      const nudge = one.had('NUDGE');
      const excuse = nudge?.excuse ?? null;
      return {
        ...around(user, one), streak: one.streak, inAt: one.doneAt?.toISOString() ?? null, here: one.here, excuse, nudged: !!nudge, bracelet: bracelets.get(user.id)!, lines: one.done || one.room || nudge ? [] : linesFor(toPerson(user), one),
        line: one.room ? `studying in ${one.room.title}` : one.done ? (one.doneAt ? `done at ${clockTime(one.doneAt, profile.timezone)}` : 'done for today') : excuse ? `“${excuse}”` : isMissing(one.away) ? `away for ${one.away} days` : 'not done yet',
      };
    }),
  ];
  const guest = isSharedGuestAccount(self);
  const others = rest.map(({ user, state }): TodayFriend => {
    const { id } = user;
    if (!shows(id)) return { ...toPerson(user), look: readLook(saved.get(id)?.look, id), rank: null, in: false, room: null, away: null, cheered: false, nudged: false, lines: [], state: 'none', private: true, shared: 0 };
    const one = standing(id);
    // A hello counts for a week, so that they do not get one every day.
    const nudged = given.some((nudge) => nudge.toId === id && nudge.kind === 'NUDGE' && nudge.day > helloSince(one.theirs));
    const hello = isMissing(one.away) && !one.done && !nudged && (hellos.find(({ toId }) => toId === id)?._count ?? 0) < HELLOS;
    return { ...around(user, one), nudged, lines: hello ? linesFor(toPerson(user), one) : [], state: state === 'partner' ? 'none' : state, private: false, shared: shared.get(id) ?? 0 };
  }).sort((a, b) => Number(b.state === 'asking') - Number(a.state === 'asking') || Number(!!b.room) - Number(!!a.room) || Number(a.private) - Number(b.private) || b.shared - a.shared || a.name.localeCompare(b.name));

  const nameOf = (id: string) => { const user = friends.find((one) => one.user.id === id)?.user; return user && { id, name: firstName(user) }; };
  const known = readMemory(profile.prompts);
  const memory = merge(known, memoryFrom(sent));
  if (!guest && !sameMemory(known, memory)) await prisma.socialProfile.updateMany({ where: { userId }, data: { prompts: memory as object } });
  const price = winBackPrice(profile);
  return {
    people, friends: others,
    presents: waiting.flatMap(({ id, fromId }) => { const from = nameOf(fromId); return from ? [{ id, from }] : []; }),
    promises: pledges.flatMap(({ id, status, kind, minutes, days: length, endsAt, createdBy, members }) => {
      const mineOf = members.find((one) => one.userId === userId)!;
      const with_ = nameOf(members.find((one) => one.userId !== userId)?.userId ?? '');
      // What I asked myself waits for them, so there is nothing to say to me.
      if (!with_ || (status === 'PROPOSED' && createdBy === userId)) return [];
      return [{
        id, with: with_, title: kind === 'COHORT' ? 'Finish a course together' : pledgeTitle({ kind, minutes, days: length }, null), state: ({ PROPOSED: 'asked', ACTIVE: 'active', KEPT: 'kept' } as const)[status as 'PROPOSED' | 'ACTIVE' | 'KEPT'],
        toGo: Math.max(0, mineOf.target - mineOf.done), daysLeft: endsAt ? Math.max(0, Math.ceil((endsAt.getTime() - now.getTime()) / DAY_MS)) : 0, mineToday: kind === 'COHORT' || mineOf.lastDay === today,
      }];
    }),
    toMe: toMe.flatMap(({ id, fromId, kind, text, answeredAt, excuse, createdAt }) => { const from = nameOf(fromId); return from ? [{ id, from, kind: kind as 'NUDGE' | 'CHEER', line: text ?? '', answered: !!answeredAt || !!excuse, at: createdAt.toISOString() }] : []; }),
    badges: fresh,
    // Me and at least two others, otherwise it is no group.
    groups: groups.filter((group) => group.people.length > 2),
    me: {
      id: userId, streak: mine.streak, longest: profile.longestStreak, goal: day.goal, minutes, done: day.done, guest, code: guest ? '' : profile.friendCode,
      dressed: (profile.look as { shape?: string } | null)?.shape !== undefined, restores: profile.restores, extra: profile.extra, xp: profile.xp, wears, memory,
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

/** How today goes in my chats: me, and whoever shows me their days. Everybody else is only counted. */
async function groupsToday(userId: string, where: Prisma.ConversationWhereInput, now = new Date()): Promise<GroupToday[]> {
  const chats = await prisma.conversation.findMany({
    where: { ...where, participants: { some: { userId, leftAt: null } } }, orderBy: { channel: { updatedAt: 'desc' } }, take: GROUPS,
    select: {
      kind: true, title: true, channel: { select: { id: true } },
      participants: { orderBy: { joinedAt: 'asc' }, select: { leftAt: true, user: { select: { ...personSelect, socialProfile: { select: { timezone: true, look: true, privacy: true } } } } } },
    },
  });
  // Deleting a chat for myself does not take me out of the two of us.
  const crowds = chats.map(({ kind, participants }) => participants.filter(({ leftAt }) => !leftAt || kind === 'DIRECT').map(({ user }) => user));
  const people = new Map(crowds.flat().map((user) => [user.id, user]));
  const date = now.toISOString().slice(0, 10);
  const [ties, days] = await Promise.all([
    tiesOf(userId, [...people.keys()]),
    prisma.activityDay.findMany({ where: { userId: { in: [...people.keys()] }, done: true, day: { gte: addDays(date, -1), lte: addDays(date, 1) } }, select: { userId: true, day: true } }),
  ]);
  const shows = (id: string) => {
    const { tie, shut } = ties.get(id)!;
    return !shut && maySee(tie as Tie, readPrivacy(people.get(id)!.socialProfile?.privacy).days);
  };
  return chats.map(({ kind, title, channel }, index): GroupToday => {
    const shown = crowds[index].filter(({ id }) => shows(id)).map((user) => {
      const { timezone = 'UTC', look = null } = user.socialProfile ?? {};
      const day = days.find((row) => row.userId === user.id && row.day === dayIn(timezone, now));
      return { id: user.id, name: firstName(user), look: readLook(look, user.id), in: !!day };
    });
    const other = kind === 'DIRECT' && crowds[index].find(({ id }) => id !== userId);
    // Whoever is in goes first when there are more than fit.
    const fit = shown.length <= FEW ? shown : [...shown].sort((a, b) => Number(b.id === userId) - Number(a.id === userId) || Number(b.in) - Number(a.in)).slice(0, FEW);
    return {
      chatId: channel!.id, title: other ? firstName(other) : title ?? 'Group',
      people: fit, others: crowds[index].length - fit.length, in: shown.filter((one) => one.in).length, total: crowds[index].length,
    };
  });
}

/** The same for one chat, for its panel. Null when it is not mine. */
export const loadGroupToday = async (userId: string, chatId: string): Promise<GroupToday | null> => (await groupsToday(userId, { channel: { id: chatId } }))[0] ?? null;
