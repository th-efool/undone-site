import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { SHARED_GUEST_EMAILS, isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import {
  LIMITS, PARTS, SEEN_AS, maySee, readFindable, readPrivacy,
  type DayMark, type ListKind, type MyProfilePatch, type MyProfileSettings, type Part, type PeopleList, type PeoplePage, type PersonCard, type PersonProfile, type PersonRow, type SeenAs, type Tie,
} from '@/src/modules/social/shared/people';
import { readLook } from '@/src/modules/social/shared/look';
import { CROWD } from '@/src/modules/social/shared/photo';
import { addDays, dayIn, daysBetween, streakNow } from '@/src/modules/social/shared/rules';
import { checkBadges, checkBadgesLater } from './badges';
import { tieOf, tiesOf, type Standing } from './follows';
import { SocialError, called, firstName, likeText, lockProfile, newFriendCode, pair, personSelect, toFull, toPerson, type Row } from './people';
import { isHere } from './sitting';

const PAGE = 50;
const FOUND = 20;
const SUGGESTED = 5;
const PHOTOS = 12;
const DAYS_SHOWN = 28;
/** The green dot: the same two minutes as in the chats. */
const JUST_NOW_MS = 120_000;

const someone = { ...personSelect, email: true, bio: true, socialProfile: true } as const;
type Someone = Prisma.UserGetPayload<{ select: typeof someone }>;
type Mutual = PersonProfile['mutual'];
const NOBODY: Mutual = { people: [], total: 0 };

/**
 * My friends. A query with a piece like this in it goes to `$queryRaw` whole, as `Prisma.sql`: the bundler loads Prisma twice,
 * and as a template of its own `$queryRaw` takes the piece for a value.
 */
const friendsOf = (userId: string) => Prisma.sql`pals AS (
  SELECT CASE WHEN "lowId" = ${userId} THEN "highId" ELSE "lowId" END AS id FROM friendships WHERE "acceptedAt" IS NOT NULL AND ("lowId" = ${userId} OR "highId" = ${userId}))`;
/** Everybody my friends are friends with, and how many of them. */
const KNOWN = Prisma.sql`known AS (
  SELECT CASE WHEN f."lowId" = pals.id THEN f."highId" ELSE f."lowId" END AS id, COUNT(*)::int AS total
  FROM pals JOIN friendships f ON f."acceptedAt" IS NOT NULL AND (f."lowId" = pals.id OR f."highId" = pals.id) GROUP BY 1)`;
/** Not me, nobody blocked either way, and not the account everybody shares. */
const meetable = (userId: string) => Prisma.sql`u.id <> ${userId}
  AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b."blockerId" = ${userId} AND b."blockedId" = u.id) OR (b."blockedId" = ${userId} AND b."blockerId" = u.id))
  AND LOWER(COALESCE(u.email, '')) <> ALL(${[...SHARED_GUEST_EMAILS]}::text[])`;

/** Friends of mine who are friends with each of them too: up to three, and how many in all. Not for whoever keeps their lists to themselves. */
async function mutualsWith(userId: string, ids: string[]): Promise<Map<string, Mutual>> {
  const others = ids.filter((id) => id !== userId);
  if (!others.length) return new Map();
  const rows = await prisma.$queryRaw<{ id: string; total: number; friends: string[] }[]>(Prisma.sql`
    WITH ${friendsOf(userId)}
    SELECT f.id, COUNT(*)::int AS total, (ARRAY_AGG(f.friend ORDER BY f.since DESC))[1:3] AS friends FROM (
      SELECT "lowId" AS id, "highId" AS friend, "acceptedAt" AS since FROM friendships WHERE "acceptedAt" IS NOT NULL AND "lowId" = ANY(${others}::text[])
      UNION ALL SELECT "highId", "lowId", "acceptedAt" FROM friendships WHERE "acceptedAt" IS NOT NULL AND "highId" = ANY(${others}::text[])
    ) f JOIN pals ON pals.id = f.friend
    WHERE NOT EXISTS (SELECT 1 FROM social_profiles s WHERE s."userId" = f.id AND s.privacy->>'people' = 'me') GROUP BY 1`);
  const people = rows.length ? await prisma.user.findMany({ where: { id: { in: [...new Set(rows.flatMap(({ friends }) => friends))] } }, select: personSelect }) : [];
  return new Map(rows.map(({ id, total, friends }) => [id, { total, people: friends.flatMap((friend) => people.filter((row) => row.id === friend).map(toPerson)) }]));
}

export function whoKnows({ people, total }: Mutual): string | null {
  if (!people.length) return null;
  const [first, second] = people.map(({ name }) => name);
  return total === 1 ? `${first} knows them` : total === 2 && second ? `${first} and ${second} know them` : `${first} and ${total - 1} more know them`;
}

/** Who can be found by name: everybody who did not switch it off. */
const findable = Prisma.sql`NOT EXISTS (SELECT 1 FROM social_profiles s WHERE s."userId" = u.id AND s.privacy->>'findable' = 'false')`;

/** People as lists show them. Whoever is blocked, either way, is not in any. */
async function rowsFor(userId: string, people: Row[]): Promise<PersonRow[]> {
  const ids = people.map(({ id }) => id);
  const [ties, mutuals] = await Promise.all([tiesOf(userId, ids), mutualsWith(userId, ids)]);
  return people.flatMap((row): PersonRow[] => {
    const { tie, followsMe, shut } = ties.get(row.id)!;
    if (shut || tie === 'blocked') return [];
    return [{ person: toFull(row), tie, followsMe, why: tie === 'friends' || tie === 'me' ? null : whoKnows(mutuals.get(row.id) ?? NOBODY) }];
  });
}

function hereOf(profile: Someone['socialProfile'], now = new Date()): PersonProfile['here'] {
  const signs = [profile?.hereAt, profile?.seenAt].flatMap((at) => at?.getTime() ?? []);
  if (!profile || !signs.length) return null;
  const last = Math.max(...signs);
  return { now: isHere(profile, now) || now.getTime() - last < JUST_NOW_MS, last: new Date(Math.min(last, now.getTime())).toISOString() };
}

/** Straight in for whoever follows me, asked to, or has talked with me before. A first message they have not answered yet is not talking. */
async function messageTo(userId: string, other: Someone, { tie, followsMe, asksMe }: Standing): Promise<PersonProfile['message']> {
  if (tie === 'me' || tie === 'blocked' || isSharedGuestAccount(other)) return 'none';
  const [me, chat] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { email: true, username: true } }),
    prisma.conversation.findUnique({ where: { directKey: [userId, other.id].sort().join(':') }, select: { askedId: true, declinedAt: true } }),
  ]);
  // They cannot write, but asking to is how they hear that it takes an account of their own.
  if (isSharedGuestAccount(me)) return 'ask';
  return followsMe || asksMe || (chat && (chat.askedId ? chat.askedId !== other.id : !chat.declinedAt)) ? 'open' : 'ask';
}

/** What the hover card and the top of a profile say. */
async function cardOf(userId: string, owner: Someone, standing: Standing): Promise<PersonCard> {
  const { tie, followsMe, asksMe } = standing;
  const [message, mutuals] = await Promise.all([messageTo(userId, owner, standing), tie === 'blocked' ? null : mutualsWith(userId, [owner.id])]);
  const profile = owner.socialProfile;
  return {
    person: toFull(owner), bio: owner.bio, look: readLook(profile?.look, owner.id), tie, followsMe, asksMe, message, open: profile?.open ?? false,
    mutual: mutuals?.get(owner.id) ?? NOBODY, here: maySee(tie, readPrivacy(profile?.privacy).here) ? hereOf(profile) : null,
  };
}

/** The light version, for resting on a name. Null when there is nobody, which is also what somebody who blocked me looks like. */
export async function personCard(userId: string, otherId: string): Promise<PersonCard | null> {
  const [owner, standing] = await Promise.all([prisma.user.findUnique({ where: { id: otherId }, select: someone }), tieOf(userId, otherId)]);
  return owner && !standing.shut ? cardOf(userId, owner, standing) : null;
}

/** Somebody's page with only the parts this viewer may see. `as` shows people their own page as others get it. */
export async function loadProfile(userId: string, username: string, as?: SeenAs): Promise<PersonProfile | null> {
  const owner = await prisma.user.findFirst({ where: called(username), select: someone });
  const real = owner && await tieOf(userId, owner.id);
  if (!owner || !real || real.shut) return null;
  const tie: Tie = real.tie === 'me' && as ? SEEN_AS[as] : real.tie;
  const pretend = tie !== real.tie;
  const profile = owner.socialProfile;
  const privacy = readPrivacy(profile?.privacy);
  const sees = (part: Part) => maySee(tie, privacy[part]);

  const [card, [counts], days, badges, both] = await Promise.all([
    cardOf(userId, owner, real),
    prisma.$queryRaw<PersonProfile['counts'][]>`SELECT
      (SELECT COUNT(*) FROM follows WHERE "followeeId" = ${owner.id} AND "acceptedAt" IS NOT NULL)::int AS followers,
      (SELECT COUNT(*) FROM follows WHERE "followerId" = ${owner.id} AND "acceptedAt" IS NOT NULL)::int AS following,
      (SELECT COUNT(*) FROM friendships WHERE "acceptedAt" IS NOT NULL AND ("lowId" = ${owner.id} OR "highId" = ${owner.id}))::int AS friends`,
    sees('days') ? fourWeeks(owner) : null,
    sees('badges') ? badgesOf(owner, tie === 'me') : null,
    real.tie === 'friends' ? together(userId, owner.id, sees('photos') && sees('days')) : null,
  ]);
  return {
    ...card,
    ...(pretend && { tie, followsMe: tie === 'friends', message: tie === 'friends' ? 'open' as const : 'ask' as const, here: sees('here') ? card.here : null }),
    counts, days, badges, askMe: sees('about') && profile?.askMe.length ? profile.askMe : null,
    photos: both?.photos ?? null, us: both?.us ?? null,
    hidden: PARTS.filter((part) => !sees(part)),
  };
}

/** From the Monday three weeks ago to this Sunday, on their own calendar. */
async function fourWeeks({ id, socialProfile: profile }: Someone): Promise<PersonProfile['days']> {
  const today = dayIn(profile?.timezone ?? 'UTC');
  // 2024-01-01 was a Monday.
  const first = addDays(today, -(daysBetween('2024-01-01', today) % 7) - 21);
  const rows = await prisma.activityDay.findMany({ where: { userId: id, day: { gte: first } }, select: { day: true, done: true, restored: true, look: true } });
  return {
    marks: Array.from({ length: DAYS_SHOWN }, (_, index) => {
      const day = addDays(first, index);
      const row = rows.find((one) => one.day === day);
      // Today is not lost before it is over.
      const mark: DayMark = row?.done ? 'in' : row?.restored ? 'kept' : day >= today ? 'ahead' : 'out';
      return { day, mark, look: row?.done ? readLook(row.look ?? profile?.look, id) : null };
    }),
    streak: profile ? streakNow(profile, today) : 0, longest: profile?.longestStreak ?? 0,
  };
}

/** On my own page they are worked out first, so that a new one is there at once. */
async function badgesOf({ id, socialProfile }: Someone, mine: boolean): Promise<PersonProfile['badges']> {
  const checked = mine ? await checkBadges(id).catch((error) => { console.error('[social] badges were not checked', error); return null; }) : null;
  const rows = checked?.got ?? await prisma.badge.findMany({ where: { userId: id }, orderBy: { earnedAt: 'desc' } });
  const pinned = (socialProfile?.pinnedBadges ?? []).filter((key) => rows.some((row) => row.key === key));
  const place = (key: string) => (pinned.includes(key) ? pinned.indexOf(key) : pinned.length);
  return {
    got: [...rows].sort((a, b) => place(a.key) - place(b.key)).map(({ key, tier, earnedAt, seenAt }) => ({ key, tier, earnedAt: earnedAt.toISOString(), fresh: mine && !seenAt })),
    pinned, counts: checked?.counts ?? null,
  };
}

/** What two friends have done together, and the photos both are in, with whoever else of mine was there. */
const withPrivacy = { ...personSelect, socialProfile: { select: { privacy: true } } } as const;
async function together(userId: string, friendId: string, withPhotos: boolean): Promise<Pick<PersonProfile, 'us' | 'photos'> | null> {
  const links = await prisma.friendship.findMany({
    where: { acceptedAt: { not: null }, OR: [{ lowId: userId }, { highId: userId }] }, include: { low: { select: withPrivacy }, high: { select: withPrivacy } },
  });
  const crowd = links.map((link) => ({ user: link.lowId === userId ? link.high : link.low, since: link.acceptedAt!.toISOString() }));
  const since = crowd.find(({ user }) => user.id === friendId)?.since;
  if (!since) return null;
  const [days, evenings, promises] = await Promise.all([
    prisma.$queryRaw<{ day: string }[]>`
      SELECT mine.day FROM activity_days mine JOIN activity_days theirs ON theirs.day = mine.day AND theirs."userId" = ${friendId} AND theirs.done
      WHERE mine."userId" = ${userId} AND mine.done AND mine.day >= ${since.slice(0, 10)} ORDER BY mine.day DESC`,
    prisma.sideBySide.count({ where: pair(userId, friendId) }),
    prisma.pledge.count({ where: { status: 'KEPT', AND: [{ members: { some: { userId } } }, { members: { some: { userId: friendId } } }] } }),
  ]);
  const us = { photos: days.length, evenings, promises, since };
  if (!withPhotos) return { us, photos: null };

  const shown = days.slice(0, PHOTOS).map(({ day }) => day);
  const rows = await prisma.activityDay.findMany({ where: { userId: { in: [userId, ...crowd.map(({ user }) => user.id)] }, day: { in: shown }, done: true }, select: { userId: true, day: true, look: true } });
  // Me first, then the friend this is about, then everybody else who shows their days.
  const others = crowd.filter(({ user }) => maySee('friends', readPrivacy(user.socialProfile?.privacy).days)).sort((a, b) => Number(b.user.id === friendId) - Number(a.user.id === friendId)).map(({ user, since: from }) => ({ id: user.id, name: firstName(user), from: from.slice(0, 10) }));
  return {
    us,
    photos: shown.map((day) => {
      const people = [{ id: userId, name: 'You', from: '' }, ...others].flatMap(({ id, name, from }) => {
        const row = from <= day && rows.find((one) => one.userId === id && one.day === day);
        return row ? [{ id, name, look: readLook(row.look, id) }] : [];
      });
      return { day, place: people[0].look.place, people: people.slice(0, CROWD) };
    }),
  };
}

/** Followers, following or friends, newest first, for whoever may see the lists. */
export async function listPeople(userId: string, username: string, kind: ListKind, cursor?: string): Promise<PeopleList | null> {
  const owner = await prisma.user.findFirst({ where: called(username), select: someone });
  const standing = owner && await tieOf(userId, owner.id);
  if (!owner || !standing || standing.shut) return null;
  if (!maySee(standing.tie, readPrivacy(owner.socialProfile?.privacy).people)) throw new SocialError(`${firstName(owner)} keeps this list to themselves.`, 403);
  const { id } = owner;
  const following = kind === 'following';
  const rows = await prisma.follow.findMany({
    where: {
      acceptedAt: { not: null }, ...(following ? { followerId: id } : { followeeId: id }),
      ...(kind === 'friends' && { follower: { followers: { some: { followerId: id, acceptedAt: { not: null } } } } }),
    },
    orderBy: [{ acceptedAt: 'desc' }, following ? { followeeId: 'asc' } : { followerId: 'asc' }], take: PAGE + 1,
    ...(cursor && { skip: 1, cursor: { followerId_followeeId: following ? { followerId: id, followeeId: cursor } : { followerId: cursor, followeeId: id } } }),
    include: { follower: { select: personSelect }, followee: { select: personSelect } },
  });
  const people = rows.slice(0, PAGE).map((row) => (following ? row.followee : row.follower));
  return { people: await rowsFor(userId, people), next: rows.length > PAGE ? people[PAGE - 1].id : null };
}

/** By the start of a username or of any word in a name: that exact username first, then friends, people we both know, the rest. */
export async function searchPeople(userId: string, text: string): Promise<PersonRow[]> {
  const asked = text.trim().replace(/^@+/, '').replace(/\s+/g, ' ').slice(0, LIMITS.name).toLowerCase();
  if (!asked) return [];
  const start = `${likeText(asked)}%`;
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    WITH ${friendsOf(userId)}, ${KNOWN}
    SELECT u.id, u.name, u.username, u.image FROM users u LEFT JOIN pals ON pals.id = u.id LEFT JOIN known ON known.id = u.id
    WHERE (u.username ILIKE ${start} OR u.name ILIKE ${start} OR u.name ILIKE ${`% ${start}`} OR u.name ILIKE ${`%-${start}`}) AND ${meetable(userId)}
      AND (${findable} OR pals.id IS NOT NULL OR LOWER(u.username) = ${asked})
    ORDER BY COALESCE(LOWER(u.username) = ${asked}, false) DESC, (pals.id IS NOT NULL) DESC, COALESCE(known.total, 0) DESC, COALESCE(u.username ILIKE ${start}, false) DESC, LOWER(u.name), u.id
    LIMIT ${FOUND}`);
  return rowsFor(userId, rows);
}

/** People my friends know, then people from a group chat of mine. Nobody without a reason, and nobody either of us already asked. */
async function suggestions(userId: string): Promise<PersonRow[]> {
  const rows = await prisma.$queryRaw<(Row & { title: string | null })[]>(Prisma.sql`
    WITH ${friendsOf(userId)}, ${KNOWN}, mates AS (
      SELECT them."userId" AS id, MIN(c.title) AS title FROM conversation_participants me
      JOIN conversations c ON c.id = me."conversationId" AND c.kind = 'GROUP' AND c.title IS NOT NULL
      JOIN conversation_participants them ON them."conversationId" = c.id AND them."leftAt" IS NULL
      WHERE me."userId" = ${userId} AND me."leftAt" IS NULL GROUP BY 1)
    SELECT u.id, u.name, u.username, u.image, mates.title FROM (SELECT id FROM known UNION SELECT id FROM mates) c
    JOIN users u ON u.id = c.id LEFT JOIN known ON known.id = c.id LEFT JOIN mates ON mates.id = c.id
    WHERE ${meetable(userId)} AND ${findable} AND (mates.id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM social_profiles s WHERE s."userId" = u.id AND s.privacy->>'people' = 'me')) AND NOT EXISTS (SELECT 1 FROM follows f WHERE (f."followerId" = ${userId} AND f."followeeId" = u.id) OR (f."followeeId" = ${userId} AND f."followerId" = u.id))
    ORDER BY COALESCE(known.total, 0) DESC, LOWER(u.name), u.id LIMIT ${SUGGESTED}`);
  const titles = new Map(rows.map(({ id, title }) => [id, title]));
  return (await rowsFor(userId, rows)).map((row) => ({ ...row, why: row.why ?? `In ${titles.get(row.person.id)} with you` }));
}

export async function loadPeoplePage(userId: string): Promise<PeoplePage> {
  const [me, profile, asking, links] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { username: true, email: true } }),
    lockProfile(prisma, userId),
    prisma.follow.findMany({ where: { followeeId: userId, acceptedAt: null }, orderBy: { createdAt: 'desc' }, take: PAGE, include: { follower: { select: personSelect } } }),
    prisma.friendship.findMany({ where: { acceptedAt: { not: null }, OR: [{ lowId: userId }, { highId: userId }] }, orderBy: { acceptedAt: 'desc' }, include: { low: { select: personSelect }, high: { select: personSelect } } }),
  ]);
  checkBadgesLater(userId);
  // The guest account answers nobody and meets nobody.
  const guest = isSharedGuestAccount(me);
  const [waiting, suggested, friends] = await Promise.all([
    guest ? [] : rowsFor(userId, asking.map(({ follower }) => follower)), guest ? [] : suggestions(userId),
    rowsFor(userId, links.map((link) => (link.lowId === userId ? link.high : link.low))),
  ]);
  return { asking: waiting, suggested, friends, me: { username: me.username, friendCode: guest ? '' : profile.friendCode, guest } };
}

const settingsOf = (profile: { open: boolean; privacy: unknown; askMe: string[]; pinnedBadges: string[]; friendCode: string }): MyProfileSettings =>
  ({ open: profile.open, findable: readFindable(profile.privacy), privacy: readPrivacy(profile.privacy), askMe: profile.askMe, pinned: profile.pinnedBadges, friendCode: profile.friendCode });

export const loadMySettings = async (userId: string) => settingsOf(await lockProfile(prisma, userId));

/** One line of plain text: no line breaks, and nothing that turns the text around it backwards. */
const line = (text: string) => text.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Changes what was sent and leaves the rest. The username has rules of its own; the route claims it. */
export async function saveMySettings(userId: string, { name, bio, open, findable, privacy, askMe, pinned, newLink }: Omit<MyProfilePatch, 'username'>): Promise<MyProfileSettings> {
  if (name !== undefined && !line(name)) throw new SocialError('Everybody needs a name.');
  return prisma.$transaction(async (tx) => {
    const profile = await lockProfile(tx, userId);
    if (name !== undefined || bio !== undefined) await tx.user.update({ where: { id: userId }, data: { ...(name !== undefined && { name: line(name) }), ...(bio !== undefined && { bio: line(bio) || null }) } });
    if (pinned?.length && await tx.badge.count({ where: { userId, key: { in: pinned } } }) < new Set(pinned).size) throw new SocialError('You can only put up badges you have.');
    return settingsOf(await tx.socialProfile.update({
      where: { userId },
      data: {
        open, ...(newLink && { friendCode: newFriendCode() }), ...((privacy || findable !== undefined) && { privacy: { ...readPrivacy(profile.privacy), ...privacy, findable: findable ?? readFindable(profile.privacy) } }), ...(pinned && { pinnedBadges: [...new Set(pinned)] }),
        ...(askMe && { askMe: [...new Set(askMe.map(line).filter(Boolean))] }),
      },
    }));
  });
}

export const badgesSeen = (userId: string) => prisma.badge.updateMany({ where: { userId, seenAt: null }, data: { seenAt: new Date() } });
