import 'server-only';
import { after } from 'next/server';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { BADGES, tierOf, type BadgeCounts } from '@/src/modules/social/shared/badges';
import { daysBetween, minuteIn } from '@/src/modules/social/shared/rules';
import { QUIET_DAYS } from '@/src/modules/social/shared/photo';

/** Minutes past midnight: too late, early, and the last ten of the day. */
const NIGHT_ENDS = 4 * 60;
const MORNING_ENDS = 7 * 60;
const LAST_MINUTES = 24 * 60 - 10;
const AWAY = 7;

export interface DoneDay { day: string; minute: number | null }

/** What the days themselves say. `days` are the ones that were done, oldest first. */
export function countDays(days: readonly DoneDay[]) {
  const at = (from: number, to: number) => days.filter(({ minute }) => minute !== null && minute >= from && minute < to).length;
  const weeks = new Map<number, number>();
  // 2024-01-01 was a Monday.
  for (const { day } of days) { const week = Math.floor(daysBetween('2024-01-01', day) / 7); weeks.set(week, (weeks.get(week) ?? 0) + 1); }
  return {
    'still-here': days.length,
    'not-even-sunday': [...weeks.values()].filter((count) => count === 7).length,
    'where-were-we': days.filter(({ day }, index) => index > 0 && daysBetween(days[index - 1].day, day) > AWAY).length,
    'before-the-kettle': at(NIGHT_ENDS, MORNING_ENDS),
    'should-be-asleep': at(0, NIGHT_ENDS),
    'by-a-whisker': at(LAST_MINUTES, 24 * 60),
  };
}

/** How far somebody is with every badge, worked out from what is stored anyway: three queries. */
export async function countBadges(userId: string): Promise<BadgeCounts> {
  const [profile, days, [rest]] = await Promise.all([
    prisma.socialProfile.findUnique({ where: { userId }, select: { longestStreak: true, timezone: true } }),
    prisma.activityDay.findMany({ where: { userId, done: true }, orderBy: { day: 'asc' }, select: { day: true, doneMinute: true, doneAt: true } }),
    prisma.$queryRaw<Omit<BadgeCounts, 'on-a-roll' | keyof ReturnType<typeof countDays>>[]>`
      WITH pals AS (
        SELECT CASE WHEN "lowId" = ${userId} THEN "highId" ELSE "lowId" END AS id, to_char("acceptedAt", 'YYYY-MM-DD') AS since
        FROM friendships WHERE "acceptedAt" IS NOT NULL AND ("lowId" = ${userId} OR "highId" = ${userId})
      ), frames AS (
        -- Every friend who belongs in one of my photos (the rule of shared/photo.ts#belongs), and whether they made it in.
        SELECT mine.day, pals.id, theirs."userId" IS NOT NULL AS made
        FROM activity_days mine JOIN pals ON pals.since <= mine.day
        LEFT JOIN activity_days theirs ON theirs."userId" = pals.id AND theirs.day = mine.day AND theirs.done
        WHERE mine."userId" = ${userId} AND mine.done AND (
          theirs."userId" IS NOT NULL OR mine.day::date - pals.since::date < ${QUIET_DAYS}::int
          OR EXISTS (SELECT 1 FROM activity_days lately WHERE lately."userId" = pals.id AND lately.done AND lately.day < mine.day AND lately.day >= to_char(mine.day::date - ${QUIET_DAYS}::int, 'YYYY-MM-DD')))
      ), promises AS (
        SELECT other."userId" AS id, COUNT(*) AS kept
        FROM pledge_members mine JOIN pledges p ON p.id = mine."pledgeId" AND p.status = 'KEPT' JOIN pledge_members other ON other."pledgeId" = p.id AND other."userId" <> mine."userId"
        WHERE mine."userId" = ${userId} GROUP BY 1
      )
      SELECT
        (SELECT COUNT(*) FROM social_events WHERE "userId" = ${userId} AND kind = 'BIG_DAY')::int AS "overdid-it",
        (SELECT COUNT(*) FROM social_events WHERE "userId" = ${userId} AND kind = 'WON_BACK')::int AS "look-who-it-is",
        (SELECT COUNT(*) FROM social_profiles WHERE "invitedById" = ${userId})::int AS "plus-one",
        (SELECT COALESCE(MAX(together), 0) FROM (SELECT COUNT(*) AS together FROM frames WHERE made GROUP BY id) one)::int AS "same-frame",
        (SELECT COUNT(*) FROM (SELECT day FROM frames GROUP BY day HAVING COUNT(*) >= 2 AND bool_and(made)) full_photo)::int AS "everybody-look-up",
        (SELECT COUNT(DISTINCT day) FROM side_by_side WHERE "lowId" = ${userId} OR "highId" = ${userId})::int AS "pull-up-a-chair",
        (SELECT COUNT(*) FROM social_parcels WHERE "fromId" = ${userId} AND kind = 'LEFT')::int AS "left-you-something",
        (SELECT COUNT(*) FROM nudges WHERE "fromId" = ${userId} AND kind = 'NUDGE' AND "answeredAt" IS NOT NULL)::int AS "worth-a-nudge",
        (SELECT COUNT(*) FROM nudges WHERE "toId" = ${userId} AND kind = 'NUDGE' AND "answeredAt" IS NOT NULL)::int AS "took-the-hint",
        (SELECT COUNT(*) FROM nudges WHERE "toId" = ${userId} AND excuse IS NOT NULL)::int AS "the-dog-ate-it",
        (SELECT COALESCE(SUM(kept), 0) FROM promises)::int AS "good-as-my-word",
        (SELECT COALESCE(MAX(kept), 0) FROM promises)::int AS "same-again",
        (SELECT COUNT(*) FROM pals)::int AS "got-everyone-here",
        (SELECT COALESCE(MAX(aboard), 0) FROM (
          SELECT COUNT(*) AS aboard FROM conversations c JOIN conversation_participants p ON p."conversationId" = c.id AND p."leftAt" IS NULL
          WHERE c."creatorId" = ${userId} AND c.kind = 'GROUP' GROUP BY c.id) boat)::int AS "full-boat",
        (SELECT COALESCE(MAX(written), 0) FROM (
          SELECT COUNT(*) AS written FROM (
            SELECT m."channelId", m."createdAt"::date FROM conversation_participants me
            JOIN conversations c ON c.id = me."conversationId" AND c.kind = 'DIRECT' JOIN channels ch ON ch."conversationId" = c.id
            JOIN messages m ON m."channelId" = ch.id AND m.kind <> 'SERVICE'
            WHERE me."userId" = ${userId} AND EXISTS (SELECT 1 FROM conversation_participants pal JOIN pals ON pals.id = pal."userId" WHERE pal."conversationId" = c.id)
            GROUP BY 1, 2 HAVING COUNT(DISTINCT m."authorId") = 2) both_wrote
          GROUP BY "channelId") letters)::int AS "pen-pals"`,
  ]);
  const zone = profile?.timezone ?? 'UTC';
  return {
    'on-a-roll': profile?.longestStreak ?? 0,
    // Days from before the minute was kept still know when they were done.
    ...countDays(days.map(({ day, doneMinute, doneAt }) => ({ day, minute: doneMinute ?? (doneAt && minuteIn(zone, doneAt)) }))),
    ...rest,
  };
}

/** Hands out what somebody has earned by now; the new ones have no `seenAt`. Tiers only go up, and nothing is ever taken back. */
export async function checkBadges(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, username: true } });
  // Many people share the guest account; none of it would be theirs.
  if (!user || isSharedGuestAccount(user)) return { counts: null, got: [] };
  const [counts, had] = await Promise.all([countBadges(userId), prisma.badge.findMany({ where: { userId } })]);
  const now = new Date();
  for (const badge of BADGES) {
    const tier = tierOf(badge, counts[badge.key]);
    const old = had.find(({ key }) => key === badge.key);
    if (!tier || (old && old.tier >= tier)) continue;
    if (!old) await prisma.badge.createMany({ data: [{ userId, key: badge.key, tier, earnedAt: now }], skipDuplicates: true });
    else await prisma.badge.updateMany({ where: { userId, key: badge.key, tier: { lt: tier } }, data: { tier, earnedAt: now, seenAt: null } });
  }
  return { counts, got: await prisma.badge.findMany({ where: { userId }, orderBy: { earnedAt: 'desc' } }) };
}

/** Looks once the answer is on its way, so that no action ever waits for a badge or fails because of one. */
export function checkBadgesLater(...userIds: string[]) {
  const look = async () => {
    for (const id of new Set(userIds)) await checkBadges(id).catch((error) => console.error('[social] badges were not checked', error));
  };
  try {
    after(look);
  } catch {
    // Outside a request (the evening cron, scripts) there is no answer to wait for.
    void look();
  }
}
