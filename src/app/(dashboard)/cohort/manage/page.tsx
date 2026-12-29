import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { MyCohorts } from '@/src/modules/cohort/client/manage/MyCohorts';
import { listMine } from '@/src/modules/cohort/server/manage';
import { socialUser } from '@/src/modules/social/server/session';

export const metadata: Metadata = { title: 'Cohorts you run', robots: { index: false } };

export default async function Page() {
  const user = await socialUser();
  if (!user || user.guest) redirect(creationSignInUrl('/cohort/manage'));
  // If a database is down the browser asks for itself and can say so.
  const cohorts = await listMine({ userId: user.id, via: 'web' }).catch((error: unknown) => { console.error('[manage] list failed', error); return undefined; });
  return <MyCohorts initial={cohorts} />;
}
