import { notFound } from 'next/navigation';
import { CohortFrame } from '@/src/modules/cohort/client/cohort/CohortFrame';
import { visibleCohort } from '@/src/modules/cohort/server/cohort/visible-cohort';

// Private cohorts read the session, which a cached (ISR) route cannot do: it answered 500 in production.
// Public cohort data is still cached for an hour in getPublicCohort.
export const dynamic = 'force-dynamic';

export default async function CohortLayout({ children, params }: { children: React.ReactNode; params: Promise<{ cohortId: string }> }) {
  const cohort = await visibleCohort((await params).cohortId);
  if (!cohort) notFound();
  const { id, title, by, pictures, painted, learners } = cohort;
  return <CohortFrame cohort={{ id, title, by, pictures, painted, learners }}>{children}</CohortFrame>;
}
