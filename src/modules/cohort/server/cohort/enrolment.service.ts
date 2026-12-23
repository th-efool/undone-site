import 'server-only';
import { revalidateTag } from 'next/cache';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { invalidateHomeServerCache } from '@/src/server/infrastructure/cache/homeServerCache';
import { invalidateFeedCatalogCache } from '@/src/server/infrastructure/cache/feedServerCache';
import { setCachedCohortMember } from '@/src/server/infrastructure/auth/permissionsCache';
import { syncEnrollmentMongoPreferences } from '@/src/modules/messaging/server/messaging/enrollment-effects.service';
import { cohortTag } from './public-cohort';

/** The next visitor sees the new number of learners, not the one from up to an hour ago. */
export function refreshLearners(cohortId: string) {
  try {
    revalidateTag(cohortTag(cohortId), { expire: 0 });
  } catch (error) {
    console.error('Could not refresh the learners count', error);
  }
}

/** Puts somebody in a cohort they are allowed into. Repeating it changes nothing. */
export async function enrolLearner(userId: string, cohortId: string, role: 'EXPLORER' | 'CREATOR' = 'EXPLORER') {
  const membership = await prisma.cohortMember.upsert({
    where: { cohortId_userId: { cohortId, userId } }, update: {}, create: { userId, cohortId, role }, select: { role: true },
  });
  setCachedCohortMember(cohortId, userId, { isMember: true, role: membership.role });
  // Preferences live in MongoDB; the membership stands without them.
  await syncEnrollmentMongoPreferences({ userId, cohortId, action: 'enroll' });
  invalidateHomeServerCache(userId);
  invalidateFeedCatalogCache(userId);
  refreshLearners(cohortId);
  return membership;
}
