import { mapDbCohortToUiCohort } from '@/src/server/infrastructure/db/postgres/mappers/cohortMapper';
import { getPublicCohort } from '@/src/modules/cohort/server/cohort/public-cohort';
import { CohortViewerBoundary } from '@/src/modules/cohort/client/cohort/CohortViewerBoundary';
import { PrivateCohortLayout } from './PrivateCohortLayout';

// Private cohorts read the session, which a cached (ISR) route cannot do: it answered 500 in production.
// Public cohort data is still cached for an hour in getPublicCohort.
export const dynamic = 'force-dynamic';

export default async function CohortRouteLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ cohortId: string }>;
}) {
  const { cohortId } = await params;
  const pub = await getPublicCohort(cohortId);
  if (!pub) {
    return <PrivateCohortLayout cohortId={cohortId}>{children}</PrivateCohortLayout>;
  }
  const ui = mapDbCohortToUiCohort(pub.row);
  return <CohortViewerBoundary cohort={ui}>{children}</CohortViewerBoundary>;
}
