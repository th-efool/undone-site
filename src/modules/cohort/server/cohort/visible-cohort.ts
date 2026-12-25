import 'server-only';
import { cache } from 'react';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { accessibleCohortWhere } from './cohortAccessPolicy';
import { getPublicCohort, loadCohortPage } from './public-cohort';

/** The cohort's page for whoever asks, or null when they may not see it. Asked once a request, by the header and by the open tab. */
export const visibleCohort = cache(async (cohortId: string) => {
  const pub = await getPublicCohort(cohortId);
  if (pub) return pub.page;
  const user = await getUser();
  return user?.id ? (await loadCohortPage({ id: cohortId, ...accessibleCohortWhere(user.id) }))?.page ?? null : null;
});
