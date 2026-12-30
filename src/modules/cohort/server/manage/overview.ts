import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { connectToMongoDB } from '@/src/server/infrastructure/db/mongodb/client';
import { BoundedMemoryCache } from '@/src/server/infrastructure/cache/boundedMemoryCache';
import { UserChunkProgress } from '@/src/server/database/mongo/models/UserChunkProgress';
import { CohortDraft, CohortRequest } from '@/src/server/database/mongo/models/CohortManage';
import { coverOf } from '@/src/modules/cohort/server/cohort/page';
import { publishedPieces } from '@/src/modules/cohort/server/progress/pieces';
import { readPrivacy } from '@/src/modules/social/shared/people';
import { DECIDES, managePath, may, type CohortLine, type ManageHead, type Mine, type ManagerRole, type NextStep, type Numbers, type OverviewPage, type State } from '@/src/modules/cohort/shared/manage';
import { plural } from '@/src/modules/cohort/shared/page';
import { managesNothing, runBy, seat, settingsOf, statusOf, type Actor } from './access';
import { listHistory } from './history';

const WEEK = 7 * 86_400_000;
/** One person's way through what is published now. `share` is 0 to 100. */
export interface Way { share: number; last: number; finished: boolean; stop: string | null }
interface Ways { people: Map<string, Way>; lessons: { id: string; opened: number; finished: number }[]; pieces: number }
const cache = new BoundedMemoryCache<Ways>({ maxEntries: 200, defaultTtlMs: 60_000 });
export const forgetWays = (cohortId: string) => cache.delete(cohortId);

/** Everybody's progress in one question to the database, grouped there, so thousands of learners stay quick. A minute old at most. */
export async function waysOf(cohortId: string): Promise<Ways> {
  const kept = cache.get(cohortId);
  if (kept) return kept;
  const [lessons] = await Promise.all([publishedPieces(cohortId), connectToMongoDB()]);
  const pieces = lessons.reduce((sum, lesson) => sum + lesson.ids.length, 0);
  const rows = await UserChunkProgress.aggregate<{ _id: string; last: Date; lessons: { l: string; n: number }[] }>([
    { $match: { cohortId, lessonId: { $in: lessons.map((lesson) => lesson.lessonId) } } },
    { $group: { _id: { u: '$userId', l: '$lessonId' }, last: { $max: '$lastWatchedAt' }, done: { $addToSet: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, '$chunkId', '$$REMOVE'] } } } },
    { $group: { _id: '$_id.u', last: { $max: '$last' }, lessons: { $push: { l: '$_id.l', n: { $size: '$done' } } } } },
  ]).allowDiskUse(true).exec();
  // Nobody stopped at a lesson that was added after they had finished the rest.
  const since = new Map((await prisma.lesson.findMany({ where: { id: { in: lessons.map((lesson) => lesson.lessonId) } }, select: { id: true, createdAt: true } })).map((row) => [row.id, row.createdAt]));
  const size = new Map(lessons.map((lesson, index) => [lesson.lessonId, { index, total: lesson.ids.length }]));
  const tally = lessons.map((lesson) => ({ id: lesson.lessonId, opened: 0, finished: 0 }));
  const people = new Map<string, Way>();
  for (const row of rows) {
    let done = 0;
    let furthest = -1;
    const whole = new Set<string>();
    for (const { l, n } of row.lessons) {
      const place = size.get(l);
      if (!place) continue;
      tally[place.index].opened++;
      if (n >= place.total) { tally[place.index].finished++; whole.add(l); }
      done += Math.min(n, place.total);
      furthest = Math.max(furthest, place.index);
    }
    people.set(row._id, { share: pieces ? Math.floor((done / pieces) * 100) : 0, last: new Date(row.last).getTime(), finished: pieces > 0 && done >= pieces, stop: lessons.some(({ lessonId }) => !whole.has(lessonId) && (since.get(lessonId)! <= row.last || row.lessons.some(({ l }) => l === lessonId))) ? lessons[furthest]?.lessonId ?? null : null });
  }
  const answer = { people, lessons: tally, pieces };
  cache.set(cohortId, answer);
  return answer;
}
export const stateOf = (way: Way | undefined, now = Date.now()): State => (!way ? 'new' : way.finished ? 'finished' : now - way.last < WEEK ? 'learning' : 'quiet');

const WEEKS = 8;
/** Who finished at least one piece in each of the last weeks. `completedAt` is never rewritten, so an old week stays what it was. */
async function finishedByWeek(cohortId: string, learners: ReadonlySet<string>): Promise<number[]> {
  await connectToMongoDB();
  const now = Date.now();
  const rows = await UserChunkProgress.aggregate<{ _id: { u: string; ago: number } }>([
    { $match: { cohortId, completedAt: { $gt: new Date(now - WEEKS * WEEK) } } },
    { $group: { _id: { u: '$userId', ago: { $floor: { $divide: [{ $subtract: [new Date(now), '$completedAt'] }, WEEK] } } } } },
  ]).allowDiskUse(true).exec();
  const weeks = new Array<number>(WEEKS).fill(0);
  for (const { _id: { u, ago } } of rows) if (learners.has(u) && ago >= 0 && ago < WEEKS) weeks[WEEKS - 1 - ago]++;
  return weeks;
}

/** Learners only: whoever runs the cohort would skew what they look at. */
export async function numbersOf(cohortId: string): Promise<Numbers> {
  const [members, ways, rows] = await Promise.all([
    prisma.cohortMember.findMany({ where: { cohortId, role: 'EXPLORER' }, select: { userId: true, joinedAt: true, cohort: { select: { creatorId: true } }, user: { select: { socialProfile: { select: { privacy: true } } } } } }),
    waysOf(cohortId),
    prisma.lesson.findMany({ where: { season: { cohortId } }, select: { id: true, title: true, season: { select: { title: true } } } }),
  ]);
  const learners = members.filter((member) => member.userId !== member.cohort.creatorId);
  const now = Date.now();
  const names = new Map(rows.map((row) => [row.id, row]));
  const lessons = new Map(ways.lessons.map((lesson) => [lesson.id, { id: lesson.id, title: names.get(lesson.id)?.title ?? '', season: names.get(lesson.id)?.season.title ?? '', opened: 0, finished: 0, stopped: 0 }]));
  const states = { new: 0, learning: 0, quiet: 0, finished: 0, private: 0 };
  let thisWeek = 0;
  for (const { userId, user } of learners) {
    const way = ways.people.get(userId);
    const state = stateOf(way, now);
    // The same rule as the list of people, so a number and what it opens agree.
    states[(state === 'learning' || state === 'quiet') && readPrivacy(user.socialProfile?.privacy).days === 'me' ? 'private' : state]++;
    if (way && now - way.last < WEEK) thisWeek++;
    if (state === 'quiet' && way?.stop) lessons.get(way.stop)!.stopped++;
  }
  // Of everybody who ever opened a lesson; people who left still tell something about it.
  for (const lesson of ways.lessons) Object.assign(lessons.get(lesson.id)!, { opened: lesson.opened, finished: lesson.finished });
  return {
    joined: learners.length, joinedWeek: learners.filter((member) => now - member.joinedAt.getTime() < WEEK).length, learning: thisWeek,
    started: learners.length - states.new, finished: states.finished, states,
    weeks: await finishedByWeek(cohortId, new Set(learners.map((member) => member.userId))), lessons: [...lessons.values()],
  };
}

const face = {
  id: true, title: true, coverImage: true, categories: true, tags: true, primaryTopic: true,
  seasons: { orderBy: { order: 'asc' }, select: { _count: { select: { lessons: { where: { isPublished: true } } } }, lessons: { where: { isPublished: true, videoId: { not: null } }, orderBy: { order: 'asc' }, take: 1, select: { videoId: true } } } },
} satisfies Prisma.CohortSelect;
const faceOf = (row: Prisma.CohortGetPayload<{ select: typeof face }>) => ({ id: row.id, title: row.title, ...coverOf(row, row.seasons.flatMap((season) => season.lessons)[0]?.videoId ?? null) });

/** Around every page: which cohort this is, and who I am in it. */
export async function readHead(actor: Actor, cohortId: string): Promise<ManageHead> {
  const mine = await seat(actor, cohortId, 'look');
  return { ...faceOf(await prisma.cohort.findUniqueOrThrow({ where: { id: cohortId }, select: face })), role: mine.role, status: statusOf(mine.cohort) };
}

export async function readOverview(actor: Actor, cohortId: string): Promise<OverviewPage> {
  const mine = await seat(actor, cohortId, 'look');
  const { listRequests } = await import('./requests');
  const [numbers, draft, requests, history, cohort] = await Promise.all([
    numbersOf(cohortId), connectToMongoDB().then(() => CohortDraft.exists({ _id: cohortId })), listRequests(actor, cohortId), listHistory(actor, cohortId, {}, 5),
    prisma.cohort.findUniqueOrThrow({ where: { id: cohortId }, select: { coverImage: true, subtitle: true, description: true, learningOutcomes: true, visibility: true, inviteCode: true, inviteExpiresAt: true } }),
  ]);
  const status = statusOf(mine.cohort);
  const edits = may(mine.role, 'edit');
  const next: NextStep[] = [];
  const add = (key: string, title: string, line: string, to: Parameters<typeof managePath>[1]) => { if (next.length < 4) next.push({ key, title, line, to: managePath(cohortId, to) }); };
  if (status !== 'archived') {
    if (edits && draft) add('draft', 'Publish your lesson changes', 'Learners still see the old ones', 'lessons');
    if (!numbers.lessons.length && edits) add('empty', 'Add a first lesson', 'There is nothing to learn here yet', 'lessons');
    if (status === 'offline' && may(mine.role, 'run')) add('offline', 'This cohort is offline', 'Nobody can open it until you put it back', 'settings');
    const stop = numbers.lessons.reduce<Numbers['lessons'][number] | null>((most, lesson) => (lesson.stopped > (most?.stopped ?? 0) ? lesson : most), null);
    // A few people prove nothing: the hint needs at least five who started and three at the same place.
    if (edits && stop && stop.stopped >= 3 && numbers.started >= 5) add('stop', `Look at “${stop.title}”`, `${stop.stopped} people went quiet there`, 'lessons');
    if (status === 'private' && numbers.joined === 0 && !(cohort.inviteCode && (!cohort.inviteExpiresAt || cohort.inviteExpiresAt > new Date()))) add('invite', 'Invite the first people', 'Nobody can come in without an invite', 'people');
    if (edits && !cohort.subtitle?.trim() && !cohort.description?.trim()) add('about', 'Say what this cohort is about', 'People decide by one good line', 'details');
    else if (edits && !cohort.learningOutcomes.length) add('outcomes', 'Say what people will learn', 'It is the first thing they look for', 'details');
  }
  return { id: cohortId, title: mine.cohort.title, role: mine.role, status, numbers, next, latest: history.lines, requests };
}

/** Everything I run. */
export const listMine = async (actor: Actor): Promise<CohortLine[]> => (await readMine(actor)).cohorts;
export async function readMine(actor: Actor): Promise<Mine> {
  if (await managesNothing(actor.userId)) return { cohorts: [], learning: 0 };
  const cohorts = await prisma.cohort.findMany({
    where: { ...runBy(actor.userId), ...(actor.via === 'claude' && actor.cohorts ? { id: { in: [...actor.cohorts] } } : {}) }, orderBy: { updatedAt: 'desc' }, take: 200,
    select: {
      ...face, creatorId: true, isPublished: true, visibility: true, creationSettings: true, inviteCode: true, inviteExpiresAt: true, members: { where: { userId: actor.userId }, select: { role: true } },
      _count: { select: { members: { where: { role: 'EXPLORER' } } } },
    },
  });
  if (!cohorts.length) return { cohorts: [], learning: 0 };
  const ids = cohorts.map((cohort) => cohort.id);
  await connectToMongoDB();
  const [active, drafts, requests] = await Promise.all([
    UserChunkProgress.aggregate<{ _id: string; people: string[] }>([
      { $match: { cohortId: { $in: ids }, lastWatchedAt: { $gte: new Date(Date.now() - WEEK) } } }, { $group: { _id: '$cohortId', people: { $addToSet: '$userId' } } },
    ]).allowDiskUse(true).exec(),
    CohortDraft.find({ _id: { $in: ids } }, { _id: 1 }).lean().exec(),
    CohortRequest.aggregate<{ _id: { cohort: string; kind: string }; mine: number; all: number }>([
      { $match: { cohortId: { $in: ids }, state: 'open', until: { $gt: new Date() } } }, { $group: { _id: { cohort: '$cohortId', kind: '$kind' }, mine: { $sum: { $cond: [{ $eq: ['$forUser', actor.userId] }, 1, 0] } }, all: { $sum: { $cond: [{ $ifNull: ['$forUser', false] }, 0, 1] } } } },
    ]).exec(),
  ]);
  const members = active.length ? await prisma.cohortMember.findMany({ where: { cohortId: { in: ids }, role: 'EXPLORER', userId: { in: [...new Set(active.flatMap((row) => row.people))] } }, select: { cohortId: true, userId: true } }) : [];
  const inside = Map.groupBy(members, (member) => member.cohortId);
  const [waiting, asked] = [new Set(drafts.map((row) => row._id)), Map.groupBy(requests, (row) => row._id.cohort)];
  const lines = cohorts.map((cohort): CohortLine => {
    const role: ManagerRole = cohort.creatorId === actor.userId ? 'owner' : cohort.members[0]?.role === 'CREATOR' ? 'co-manager' : 'moderator';
    const status = statusOf({ isPublished: cohort.isPublished, visibility: cohort.visibility, settings: settingsOf(cohort.creationSettings) });
    const lessons = cohort.seasons.reduce((sum, season) => sum + season._count.lessons, 0);
    const request = asked.get(cohort.id) ?? [];
    // Only what this person may decide: the page behind it shows them nothing else.
    const yes = request.reduce((sum, { _id: { kind }, all }) => sum + (Object.hasOwn(DECIDES, kind) && may(role, DECIDES[kind as keyof typeof DECIDES]) ? all : 0), 0);
    const door = cohort.inviteCode && (!cohort.inviteExpiresAt || cohort.inviteExpiresAt > new Date());
    const [line, to] = request.some((row) => row.mine) ? ['You are offered this cohort', managePath(cohort.id)] as const
      : status === 'archived' ? [null, null] as const
      : yes ? [`Your AI is waiting for your yes on ${plural(yes, 'thing')}`, managePath(cohort.id, 'ai')] as const
      : waiting.has(cohort.id) && may(role, 'edit') ? ['Publish your lesson changes', managePath(cohort.id, 'lessons')] as const
      : !lessons && may(role, 'edit') ? ['Add a first lesson', managePath(cohort.id, 'lessons')] as const
      : status === 'private' && !cohort._count.members && !door && may(role, 'run') ? ['Invite the first people', managePath(cohort.id, 'people')] as const : [null, null] as const;
    return { ...faceOf(cohort), role, status, joined: cohort._count.members, learning: new Set(inside.get(cohort.id)?.map((member) => member.userId)).size, lessons, waiting: line, waitingTo: to };
  });
  return { cohorts: lines, learning: new Set(members.map((member) => member.userId)).size };
}
