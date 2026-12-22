import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { resolveCreationOwner } from '@/src/server/infrastructure/auth/getCreationOwner';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { cohortIntakeEnabled } from '@/src/modules/cohort-builder/shared/cohort-builder/intake';
import { CohortIntakeScreen, CohortStartUnavailable } from '@/src/modules/cohort-builder/client/cohortBuilder/CohortIntakeScreen';
import { PhoneProvider } from '@/src/modules/cohort-builder/client/cohortBuilder/mobile/phone';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Create a cohort',
};

export const dynamic = 'force-dynamic';
export default async function StartCohortPage() {
  const owner = await resolveCreationOwner();
  if (owner.status === 'signed_out') redirect(creationSignInUrl('/quest/start'));
  return (
    <PhoneProvider hint={/Mobi/i.test((await headers()).get('user-agent') ?? '')}>
      {/* Signed in but the account lookup failed: never bounce a signed-in learner to sign-in. */}
      {owner.status === 'unavailable' ? (
        <CohortStartUnavailable />
      ) : (
        <CohortIntakeScreen
          key={owner.ownerId}
          ownerId={owner.ownerId}
          enabled={cohortIntakeEnabled(owner.ownerId, process.env)}
        />
      )}
    </PhoneProvider>
  );
}
