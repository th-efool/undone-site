import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { PeoplePage } from '@/src/modules/social/client/people/PeoplePage';
import { loadPeoplePage } from '@/src/modules/social/server/profile';
import { socialUser } from '@/src/modules/social/server/session';

export const metadata: Metadata = { title: 'Find people', robots: { index: false } };

export default async function FindPeoplePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await socialUser();
  if (!user) redirect(creationSignInUrl('/people'));
  // If the database is down the browser asks for itself and can say so.
  const initial = await loadPeoplePage(user.id).catch((error: unknown) => {
    console.error('[People] page failed:', error);
    return undefined;
  });
  return <PeoplePage initial={initial} start={(await searchParams).q} />;
}
