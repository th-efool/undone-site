import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { connectToMongoDB } from '@/src/server/infrastructure/db/mongodb/client';
import { UserCohortConfig } from '@/src/server/database/mongo/models/UserCohortConfig';
import type { CohortViewer } from '@/src/modules/cohort/shared/page';
import { cohortStanding } from '@/src/modules/cohort/server/progress/standing';

/** What a member sees on the cohort page beyond what everybody sees. */
export async function insideCohort(userId: string, cohortId: string, guest: boolean): Promise<NonNullable<CohortViewer['inside']>> {
  const [standing, community, config, [counts]] = await Promise.all([
    cohortStanding(guest ? null : userId, cohortId),
    guest ? null : prisma.community.findUnique({ where: { cohortId }, select: { chatEnabled: true } }),
    guest ? null : connectToMongoDB().then(() => UserCohortConfig.findOne({ userId, cohortId }).select({ isPaused: 1, pausedUntil: 1 }).lean<{ isPaused?: boolean; pausedUntil?: Date | null }>().exec()),
    prisma.$queryRaw<{ events: number; notes: number }[]>`SELECT
      (SELECT COUNT(*)::int FROM study_rooms WHERE "cohortId" = ${cohortId} AND status = 'OPEN' AND "endsAt" > NOW() AT TIME ZONE 'UTC') AS events,
      (SELECT COUNT(*)::int FROM shared_note_cohorts WHERE "cohortId" = ${cohortId} AND "hiddenAt" IS NULL) AS notes`,
  ]);
  return {
    guest,
    paused: Boolean(config?.isPaused) && (!config?.pausedUntil || new Date(config.pausedUntil) > new Date()),
    chat: community?.chatEnabled ?? false,
    standing,
    events: counts.events,
    notes: counts.notes,
  };
}
