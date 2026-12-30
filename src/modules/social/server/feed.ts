import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { badgeOf } from '@/src/modules/social/shared/badges';
import type { Feed, FeedItem } from '@/src/modules/social/shared/cards';
import { gradeName, numeral, type Grade } from '@/src/modules/social/shared/grades';
import { readLook } from '@/src/modules/social/shared/look';
import { maySee, readPrivacy } from '@/src/modules/social/shared/people';
import { dayIn } from '@/src/modules/social/shared/rules';
import { blockedWith, personSelect, toPerson } from './people';

const PAGE = 12;
/** One person can have several on a day, and they become one line. */
const READ = PAGE * 4;
const HISTORY_DAYS = 45;
/** For so long a friend can still be cheered for it. */
export const CHEER_DAYS = 3;
/** Never SEASON: that one belongs to the learner alone. */
export const FEED_KINDS = ['STREAK', 'WON_BACK', 'BIG_DAY', 'FINISHED', 'PLEDGE', 'BRACELET', 'GRADE'];
/** What anybody would stop and say something about. */
const BIG = { GRADE: 3, STREAK: 30, WON_BACK: 14, BRACELET: 0, FINISHED: 0 } as const;
const sizeOf = (data: unknown) => { const { days, grade, count } = (data ?? {}) as { days?: number; grade?: number; count?: number }; return grade ?? days ?? count; };
export const isBig = (kind: string, data: unknown) => (sizeOf(data) ?? 0) >= (BIG[kind as keyof typeof BIG] ?? Infinity);

/** What it was, without ever saying what they learn. */
export function feedWords(kind: string, data: unknown): string | null {
  const { days, minutes, grade } = (data ?? {}) as { days?: number; minutes?: number; grade?: Grade };
  switch (kind) {
    case 'STREAK': return days ? `made it to ${days} days in a row` : null;
    case 'WON_BACK': return days ? `won ${days} days back` : null;
    case 'BIG_DAY': return minutes ? `studied for ${minutes >= 90 ? `${Math.round(minutes / 6) / 10} hours` : `${minutes} minutes`} in one day` : 'had a huge day';
    case 'FINISHED': return 'finished a whole course';
    case 'PLEDGE': return 'kept a promise with a friend';
    case 'BRACELET': return 'finished a bracelet with a friend';
    case 'GRADE': return grade ? `reached grade ${numeral(grade)}, ${gradeName(grade)}` : null;
    default: return null;
  }
}

/** What friends, and the people I follow who show me their days, pulled off lately. Newest first, one line per person and day. */
export async function loadFeed(userId: string, before?: string): Promise<Feed> {
  const until = before && !Number.isNaN(Date.parse(before)) ? new Date(before) : new Date();
  const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000);
  const [follows, friendships, blocked, me] = await Promise.all([
    prisma.follow.findMany({ where: { followerId: userId, acceptedAt: { not: null } }, select: { followee: { select: { ...personSelect, socialProfile: { select: { privacy: true, look: true } } } } } }),
    prisma.friendship.findMany({ where: { acceptedAt: { not: null }, OR: [{ lowId: userId }, { highId: userId }] }, select: { lowId: true, highId: true } }),
    blockedWith(userId),
    prisma.socialProfile.findUnique({ where: { userId }, select: { timezone: true } }),
  ]);
  const friends = new Set(friendships.map(({ lowId, highId }) => (lowId === userId ? highId : lowId)));
  const tie = (id: string) => (friends.has(id) ? 'friends' as const : 'following' as const);
  const around = follows.map(({ followee }) => followee).filter(({ id }) => !blocked.has(id));
  const sees = (part: 'days' | 'badges') => around.filter(({ id, socialProfile }) => maySee(tie(id), readPrivacy(socialProfile?.privacy)[part])).map(({ id }) => id);
  const at = { gte: since, lt: until };
  const [events, badges, cheers] = await Promise.all([
    prisma.socialEvent.findMany({ where: { OR: [{ userId: { in: sees('days') }, kind: { in: FEED_KINDS.filter((kind) => kind !== 'GRADE') } }, { userId: { in: sees('badges') }, kind: 'GRADE' }], createdAt: at }, orderBy: { createdAt: 'desc' }, take: READ }),
    prisma.badge.findMany({ where: { userId: { in: sees('badges') }, earnedAt: at }, orderBy: { earnedAt: 'desc' }, take: READ }),
    prisma.nudge.findMany({ where: { fromId: userId, kind: 'CHEER', createdAt: { gte: new Date(Date.now() - (CHEER_DAYS + 1) * 86_400_000) } }, select: { toId: true, createdAt: true } }),
  ]);
  const moments = [
    ...events.flatMap(({ userId: id, kind, data, createdAt }) => { const words = feedWords(kind, data as Prisma.JsonValue); return words ? [{ id, words, what: { kind, ...(sizeOf(data) !== undefined && { n: sizeOf(data) }) }, at: createdAt }] : []; }),
    ...badges.flatMap(({ userId: id, key, earnedAt }) => { const badge = badgeOf(key); return badge ? [{ id, words: `got the badge “${badge.name}”`, what: { kind: 'BADGE' }, at: earnedAt }] : []; }),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  // Neither list may end in the middle: beyond the older end of a full one something could be missing.
  const ends = [events.length === READ ? events.at(-1)!.createdAt : null, badges.length === READ ? badges.at(-1)!.earnedAt : null].filter((end) => end !== null);
  const safe = ends.length ? new Date(Math.max(...ends.map((end) => end.getTime()))) : null;

  const zone = me?.timezone ?? 'UTC';
  const lines = new Map<string, FeedItem & { oldest: Date }>();
  let more = !!safe;
  for (const { id, words, what, at: when } of moments) {
    if (safe && when < safe) break;
    const key = `${id}:${dayIn(zone, when)}`;
    const line = lines.get(key);
    if (line) { if (!line.words.includes(words)) { line.words.push(words); line.what.push(what); } line.oldest = when; continue; }
    if (lines.size === PAGE) { more = true; break; }
    const user = around.find((one) => one.id === id)!;
    lines.set(key, {
      id: key, person: toPerson(user), look: readLook(user.socialProfile?.look, id), at: when.toISOString(), words: [words], what: [what], oldest: when,
      cheer: !friends.has(id) || Date.now() - when.getTime() > CHEER_DAYS * 86_400_000 ? 'no' : cheers.some(({ toId, createdAt }) => toId === id && createdAt >= when) ? 'sent' : 'yes',
    });
  }
  const items = [...lines.values()];
  // The end of the last line, so that the next page does not begin inside it.
  const end = items.length ? new Date(Math.min(...items.map(({ oldest }) => oldest.getTime()))) : safe;
  return { items: items.map(({ id, person, look, at, words, what, cheer }) => ({ id, person, look, at, words, what, cheer })), next: more && end ? end.toISOString() : null };
}
