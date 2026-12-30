import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { BEADS } from '@/src/modules/social/shared/bracelet';
import { gradeOf, wearsOf, type Feats } from '@/src/modules/social/shared/grades';
import type { Tx } from './people';

const EVENINGS = 10;
/** What somebody's creature may wear: by their grade, and by what they did with friends. */
export async function wearsFor(db: Tx | typeof prisma, userId: string, xp: number) {
  const [feats] = await db.$queryRaw<Feats[]>`
    SELECT
      EXISTS (SELECT 1 FROM activity_days mine JOIN activity_days theirs ON theirs.day = mine.day AND theirs.done
        JOIN friendships f ON f."lowId" = LEAST(${userId}, theirs."userId") AND f."highId" = GREATEST(${userId}, theirs."userId") AND to_char(f."acceptedAt", 'YYYY-MM-DD') <= mine.day
        WHERE mine."userId" = ${userId} AND mine.done AND theirs."userId" <> mine."userId" GROUP BY theirs."userId" HAVING COUNT(*) >= ${BEADS}::int)
        OR EXISTS (SELECT 1 FROM social_events WHERE "userId" = ${userId} AND kind = 'BRACELET') AS bracelet,
      (SELECT COUNT(DISTINCT day) >= ${EVENINGS}::int FROM side_by_side WHERE "lowId" = ${userId} OR "highId" = ${userId}) AS evenings,
      EXISTS (SELECT 1 FROM pledge_members m JOIN pledges p ON p.id = m."pledgeId" AND p.status = 'KEPT' WHERE m."userId" = ${userId}) AS promise`;
  return wearsOf(gradeOf(xp), feats);
}
