import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { ManageFrame } from '@/src/modules/cohort/client/manage/ManageFrame';
import { ManageError, readHead } from '@/src/modules/cohort/server/manage';
import { managePath } from '@/src/modules/cohort/shared/manage';
import { socialUser } from '@/src/modules/social/server/session';

export const metadata: Metadata = { title: { default: 'Manage cohort', template: 'Undone > %s' }, robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function ManageLayout({ children, params }: { children: React.ReactNode; params: Promise<{ cohortId: string }> }) {
  const { cohortId } = await params;
  const user = await socialUser();
  if (!user || user.guest) redirect(creationSignInUrl(managePath(cohortId)));
  const head = await readHead({ userId: user.id, via: 'web' }, cohortId).catch((error: unknown) => {
    if (error instanceof ManageError) return null;
    throw error;
  });
  if (!head) notFound();
  return <ManageFrame head={head}>{children}</ManageFrame>;
}
