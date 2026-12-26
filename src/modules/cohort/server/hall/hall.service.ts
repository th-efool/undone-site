import 'server-only';
import { unstable_cache } from 'next/cache';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { connectToMongoDB } from '@/src/server/infrastructure/db/mongodb/client';
import { UserChunkProgress } from '@/src/server/database/mongo/models/UserChunkProgress';
import { SHARED_GUEST_EMAILS } from '@/src/server/infrastructure/auth/guestAccount';
import { maySee, readPrivacy } from '@/src/modules/social/shared/people';
import { addDays, dayIn, streakNow } from '@/src/modules/social/shared/rules';
import { FIELDS, type Champions, type Field, type Hall, type HallPerson } from '@/src/modules/cohort/shared/hall';
import { heroes, learned, monthEnd, perDay, podium, rank, sum, type Got, type Hour, type Ranked } from './rank';

/** Fewer people than this are not ranked. */
const CROWD = 5;
const LEGENDS = 60;
/** Reactions that say an answer helped. */
const LIKES = ['👍', '❤️', '🔥', '🎉', '🙏', '👏', '💯'];

type Fields = Record<Field, Ranked>;
/** Ids and numbers only: who they are, and whether they may be shown, is asked anew for every viewer. */
interface Board { months: Record<string, Fields>; ever: Fields; hero: Ranked; members: number }

/** Learning since real seconds are kept (`sec`), by the hour, so it can be put on everybody's own calendar. */
async function hoursOf(cohortId: string, userId?: string): Promise<Hour[]> {
  await connectToMongoDB();
  return UserChunkProgress.aggregate<Hour>([
    { $match: { cohortId, ...(userId && { userId }), sec: { $gt: 0 } } },
    { $group: {
      _id: { userId: '$userId', hour: { $dateToString: { format: '%Y-%m-%dT%H', date: { $ifNull: ['$completedAt', '$lastWatchedAt'] } } } },
      seconds: { $sum: { $cond: [{ $gt: ['$totalSeconds', 0] }, { $min: ['$sec', '$totalSeconds'] }, '$sec'] } },
    } },
    { $project: { _id: 0, userId: '$_id.userId', hour: '$_id.hour', seconds: 1 } },
  ]).exec();
}

const savesOf = (cohortId: string, userId: string | null = null) => prisma.$queryRaw<Got[]>`
  SELECT n."ownerId" AS "userId", TO_CHAR(s."createdAt", 'YYYY-MM') AS month, COUNT(*)::int AS count
  FROM shared_note_cohorts c JOIN shared_notes n ON n.id = c."sharedNoteId" JOIN shared_note_saves s ON s."sharedNoteId" = n.id
  WHERE c."cohortId" = ${cohortId} AND c."hiddenAt" IS NULL AND s."userId" <> n."ownerId" AND (${userId}::text IS NULL OR n."ownerId" = ${userId})
  GROUP BY 1, 2`;

/** Likes on answers in the cohort's chat: one a person and answer, never for answering or liking yourself. */
const likesOf = (cohortId: string) => prisma.$queryRaw<Got[]>`
  SELECT m."authorId" AS "userId", TO_CHAR(r."createdAt", 'YYYY-MM') AS month, COUNT(DISTINCT (r."messageId", r."userId"))::int AS count
  FROM communities co JOIN channels ch ON ch."communityId" = co.id
  JOIN messages m ON m."channelId" = ch.id JOIN messages asked ON asked.id = m."replyToId"
  JOIN message_reactions r ON r."messageId" = m.id
  WHERE co."cohortId" = ${cohortId} AND m."deletedAt" IS NULL AND asked."authorId" <> m."authorId" AND r."userId" <> m."authorId" AND r.emoji = ANY(${LIKES})
  GROUP BY 1, 2`;

const monthBefore = (month: string) => addDays(`${month}-01`, -1).slice(0, 7);

/** The streaks people have on Undone, the ones their profiles show. One day is no streak yet. */
async function streaksIn(cohortId: string) {
  const rows = await prisma.socialProfile.findMany({
    where: { longestStreak: { gt: 1 }, user: { OR: [{ cohortMemberships: { some: { cohortId } } }, { cohorts: { some: { id: cohortId } } }] } },
    select: { userId: true, timezone: true, streak: true, longestStreak: true, lastDoneDay: true, restores: true },
  });
  return {
    now: rank(rows.map((row): [string, number] => { const streak = streakNow(row, dayIn(row.timezone)); return [row.userId, streak > 1 ? streak : 0]; })),
    ever: rank(rows.map((row) => [row.userId, row.longestStreak])),
  };
}

async function makeBoard(cohortId: string): Promise<Board> {
  const [hours, saves, likes, streaks, members] = await Promise.all([hoursOf(cohortId), savesOf(cohortId), likesOf(cohortId), streaksIn(cohortId), prisma.cohortMember.count({ where: { cohortId } })]);
  const profiles = await prisma.socialProfile.findMany({ where: { userId: { in: [...new Set(hours.map(({ userId }) => userId))] } }, select: { userId: true, timezone: true } });
  const zones = new Map(profiles.map(({ userId, timezone }) => [userId, timezone]));
  const people = perDay(hours, (id) => zones.get(id) ?? 'UTC');
  const today = dayIn('UTC');
  const fields = (month?: string): Fields => ({
    explorers: rank([...people].map(([id, days]) => [id, month ? learned(days, month, monthEnd(month)) : learned(days)])),
    sages: rank(sum(saves, month)),
    guides: rank(sum(likes, month)),
    consistency: month ? streaks.now : streaks.ever,
  });
  const now = today.slice(0, 7);
  const before = monthBefore(now);
  return { months: { [now]: fields(now), [before]: fields(before) }, ever: fields(), hero: heroes(people, today), members };
}

/** One look at everybody's progress an hour, however many people open the page. */
const boardOf = (cohortId: string) => unstable_cache(() => makeBoard(cohortId), ['cohort-hall', cohortId], { revalidate: 3600 })();

/** Everybody of these who is still in the cohort and may be shown to this viewer. `time`: this viewer may see the days they learn. */
async function shown(userId: string, cohortId: string, ids: string[]): Promise<Map<string, HallPerson & { time: boolean }>> {
  if (!ids.length) return new Map();
  const rows = await prisma.$queryRaw<(HallPerson & { privacy: unknown; following: boolean; followed: boolean })[]>`
    SELECT u.id, COALESCE(NULLIF(SPLIT_PART(TRIM(u.name), ' ', 1), ''), u.username, 'Somebody') AS name, u.username, u.image, p.privacy,
      EXISTS (SELECT 1 FROM follows f WHERE f."followerId" = ${userId} AND f."followeeId" = u.id AND f."acceptedAt" IS NOT NULL) AS following,
      EXISTS (SELECT 1 FROM follows f WHERE f."followeeId" = ${userId} AND f."followerId" = u.id AND f."acceptedAt" IS NOT NULL) AS followed
    FROM users u LEFT JOIN social_profiles p ON p."userId" = u.id
    WHERE u.id = ANY(${ids}) AND COALESCE(u.email, '') <> ALL(${[...SHARED_GUEST_EMAILS]})
      AND (EXISTS (SELECT 1 FROM cohort_members m WHERE m."cohortId" = ${cohortId} AND m."userId" = u.id) OR EXISTS (SELECT 1 FROM cohorts c WHERE c.id = ${cohortId} AND c."creatorId" = u.id))
      AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b."blockerId" = u.id AND b."blockedId" = ${userId}) OR (b."blockedId" = u.id AND b."blockerId" = ${userId}))`;
  return new Map(rows.map(({ privacy, following, followed, ...person }) => {
    const tie = person.id === userId ? 'me' : !following ? 'none' : followed ? 'friends' : 'following';
    return [person.id, { ...person, time: maySee(tie, readPrivacy(privacy).days) }];
  }));
}

async function togetherIn(cohortId: string, month: string): Promise<NonNullable<Hall['together']>> {
  const from = new Date(`${month}-01T00:00:00Z`);
  const [notes, rooms, messages] = await Promise.all([
    prisma.sharedNoteCohort.count({ where: { cohortId, hiddenAt: null, createdAt: { gte: from } } }),
    prisma.studyRoom.count({ where: { cohortId, startsAt: { gte: from, lte: new Date() } } }),
    prisma.message.count({ where: { channel: { community: { cohortId } }, deletedAt: null, kind: { not: 'SERVICE' }, createdAt: { gte: from } } }),
  ]);
  return { notes, rooms, messages };
}

/** The cohort's best, for one of the people in it. Whether they are in it is the route's question. */
export async function hallOf(userId: string, cohortId: string): Promise<Hall> {
  const [board, legends, myHours, mySaves, profile] = await Promise.all([
    boardOf(cohortId),
    prisma.socialEvent.findMany({ where: { key: `FINISHED:${cohortId}` }, orderBy: { createdAt: 'asc' }, take: LEGENDS, select: { userId: true, createdAt: true } }),
    hoursOf(cohortId, userId),
    savesOf(cohortId, userId),
    prisma.socialProfile.findUnique({ where: { userId }, select: { timezone: true, streak: true, lastDoneDay: true, restores: true } }),
  ]);
  const ids = [board.ever, ...Object.values(board.months)].flatMap((fields) => FIELDS.flatMap((field) => fields[field])).concat(board.hero).map(({ id }) => id);
  const people = await shown(userId, cohortId, [...new Set([...ids, ...legends.map((legend) => legend.userId)])]);
  const named = (id: string): HallPerson => { const { name, username, image } = people.get(id)!; return { id, name, username, image }; };
  const may = (ranked: Ranked, time: boolean) => ranked.filter(({ id }) => { const person = people.get(id); return person && (person.time || !time); });
  const champions = (fields?: Fields): Champions[] => (board.members < CROWD || !fields ? [] : FIELDS
    .map((field) => ({ field, people: podium(may(fields[field], field === 'explorers' || field === 'consistency')).map(({ id, count }) => ({ person: named(id), count })) }))
    .filter((one) => one.people.length > 0));

  const now = dayIn('UTC').slice(0, 7);
  const months = [now, monthBefore(now)].map((of) => ({ of, now: of === now, champions: champions(board.months[of]) }));
  // Streaks are running now, so they alone do not make a month.
  const month = months.find((one) => one.champions.some(({ field }) => field !== 'consistency')) ?? months.find((one) => one.champions.length > 0) ?? null;
  const ever = champions(board.ever);
  const [hero] = board.members < CROWD ? [] : may(board.hero, true);

  const zone = profile?.timezone ?? 'UTC';
  const mine = dayIn(zone).slice(0, 7);
  const minutes = learned(perDay(myHours, () => zone).get(userId), mine, monthEnd(mine));
  return {
    month, ever,
    hero: hero ? { person: named(hero.id), minutes: hero.count } : null,
    legends: legends.filter((legend) => people.get(legend.userId)?.time).map((legend) => ({ person: named(legend.userId), at: legend.createdAt.toISOString() })),
    together: month || ever.length ? null : await togetherIn(cohortId, now),
    you: { minutes, streak: profile ? streakNow(profile, dayIn(zone)) : 0, saves: sum(mySaves, mine).get(userId) ?? 0 },
  };
}
