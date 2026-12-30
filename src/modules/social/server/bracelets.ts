import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { beadsOf, wear, type Bracelet } from '@/src/modules/social/shared/bracelet';
import { dayIn } from '@/src/modules/social/shared/rules';

export interface Link { id: string; since: Date; word: string | null }

/** The bracelets I make with these friends. Nothing of it is stored but the word: every bead is a day that is in the database anyway. */
export async function loadBracelets(userId: string, links: Link[], today: string, timeZone: string): Promise<Map<string, Bracelet>> {
  const ids = links.map(({ id }) => id);
  if (!ids.length) return new Map();
  const [both, evenings, cheers, kept] = await Promise.all([
    prisma.$queryRaw<{ id: string; day: string }[]>`
      SELECT theirs."userId" AS id, mine.day FROM activity_days mine JOIN activity_days theirs ON theirs.day = mine.day AND theirs.done AND theirs."userId" = ANY(${ids}::text[])
      WHERE mine."userId" = ${userId} AND mine.done`,
    prisma.sideBySide.findMany({ where: { OR: [{ lowId: userId, highId: { in: ids } }, { highId: userId, lowId: { in: ids } }] } }),
    prisma.nudge.findMany({ where: { kind: 'CHEER', OR: [{ fromId: userId, toId: { in: ids } }, { toId: userId, fromId: { in: ids } }] }, select: { fromId: true, toId: true, day: true } }),
    prisma.pledge.findMany({ where: { status: 'KEPT', AND: [{ members: { some: { userId } } }, { members: { some: { userId: { in: ids } } } }] }, select: { members: { select: { userId: true, completedAt: true } } } }),
  ]);
  return new Map(links.map(({ id, since, word }) => {
    // Friends since the evening, on a calendar that may be a day behind.
    const from = dayIn(timeZone, since);
    const after = (day: string) => day >= from && day <= today;
    return [id, wear(beadsOf({
      both: both.filter((row) => row.id === id).map(({ day }) => day).filter(after),
      evenings: evenings.filter(({ lowId, highId }) => lowId === id || highId === id).map(({ day }) => day).filter(after),
      cheers: cheers.filter(({ fromId, toId }) => fromId === id || toId === id).map(({ fromId, day }) => ({ day, by: fromId === userId ? 'me' as const : 'them' as const })),
      promises: kept.filter(({ members }) => members.some((one) => one.userId === id)).flatMap(({ members }) => {
        const last = Math.max(...members.map(({ completedAt }) => completedAt?.getTime() ?? 0));
        return last ? [dayIn(timeZone, new Date(last))] : [];
      }).filter(after),
    }), word, today)];
  }));
}

/** How many days two friends share already, for friends who are not partners yet. */
export async function countShared(userId: string, ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await prisma.$queryRaw<{ id: string; days: number }[]>`
    SELECT theirs."userId" AS id, COUNT(*)::int AS days FROM activity_days mine
    JOIN activity_days theirs ON theirs.day = mine.day AND theirs.done AND theirs."userId" = ANY(${ids}::text[])
    JOIN friendships f ON f."lowId" = LEAST(${userId}, theirs."userId") AND f."highId" = GREATEST(${userId}, theirs."userId") AND to_char(f."acceptedAt", 'YYYY-MM-DD') <= mine.day
    WHERE mine."userId" = ${userId} AND mine.done GROUP BY 1`;
  return new Map(rows.map(({ id, days }) => [id, days]));
}
