import 'server-only';
import { revalidateTag } from 'next/cache';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { invalidateHomeServerCache } from '@/src/server/infrastructure/cache/homeServerCache';
import { invalidateFeedCatalogCache } from '@/src/server/infrastructure/cache/feedServerCache';
import { setCachedCohortMember } from '@/src/server/infrastructure/auth/permissionsCache';
import { syncEnrollmentMongoPreferences } from '@/src/modules/messaging/server/messaging/enrollment-effects.service';
import { TurnedAway, turnedAway } from '@/src/server/infrastructure/db/postgres/repositories/cohortDoor.repo';
import { cohortTag } from './public-cohort';

/** The next visitor sees the new number of learners, not the one from up to an hour ago. */
export function refreshLearners(cohortId: string) {
  try {
    revalidateTag(cohortTag(cohortId), { expire: 0 });
  } catch (error) {
    console.error('Could not refresh the learners count', error);
  }
}

/** Puts somebody in a cohort they are allowed into. Repeating it changes nothing. Throws `TurnedAway` for somebody who was removed or blocked. */
export async function enrolLearner(userId: string, cohortId: string, role: 'EXPLORER' | 'CREATOR' = 'EXPLORER') {
  if (role !== 'CREATOR' && await turnedAway(prisma, cohortId, userId)) throw new TurnedAway();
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

/** Out for good. The creator removes anybody, a moderator only learners. False when that is not theirs to do. */
export async function removeLearner(byId: string, cohortId: string, userId: string): Promise<boolean> {
  const cohort = await prisma.cohort.findUnique({ where: { id: cohortId }, select: { creatorId: true, members: { where: { userId: { in: [byId, userId] } }, select: { userId: true, role: true } } } });
  const roleOf = (id: string) => (cohort?.creatorId === id ? 'CREATOR' : cohort?.members.find((member) => member.userId === id)?.role);
  const [mine, theirs] = [roleOf(byId), roleOf(userId)];
  if (byId === userId || !theirs || !(mine === 'CREATOR' ? theirs !== 'CREATOR' : mine === 'MODERATOR' && theirs === 'EXPLORER')) return false;
  await prisma.$transaction([
    prisma.cohortRemoval.upsert({ where: { cohortId_userId: { cohortId, userId } }, update: {}, create: { cohortId, userId } }),
    prisma.cohortMember.deleteMany({ where: { cohortId, userId } }),
  ]);
  setCachedCohortMember(cohortId, userId, { isMember: false });
  await syncEnrollmentMongoPreferences({ userId, cohortId, action: 'hide' });
  invalidateHomeServerCache(userId);
  invalidateFeedCatalogCache(userId);
  refreshLearners(cohortId);
  return true;
}
