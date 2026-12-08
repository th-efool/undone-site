import { redirect } from 'next/navigation';
import { resolveCreationOwner } from '@/src/server/infrastructure/auth/getCreationOwner';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { cohortIntakeEnabled } from '@/src/modules/cohort-builder/shared/cohort-builder/intake';
import { CohortIntakeScreen, CohortStartUnavailable } from '@/src/modules/cohort-builder/client/cohortBuilder/CohortIntakeScreen';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Create a cohort',
};

export const dynamic = 'force-dynamic';
export default async function StartCohortPage() {
  const owner = await resolveCreationOwner();
  if (owner.status === 'signed_out') redirect(creationSignInUrl('/quest/start'));
  // Signed in but the account lookup failed: never bounce a signed-in learner to sign-in.
  if (owner.status === 'unavailable') return <CohortStartUnavailable />;
  return (
    <CohortIntakeScreen
      key={owner.ownerId}
      ownerId={owner.ownerId}
      enabled={cohortIntakeEnabled(owner.ownerId, process.env)}
    />
  );
}
