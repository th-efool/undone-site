import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { BodyDoubling } from '@/src/modules/social/client/BodyDoubling';
import { loadBodyDoubling } from '@/src/modules/social/server/load';
import { socialUser, timeZoneOf } from '@/src/modules/social/server/session';

export const metadata: Metadata = {
  title: 'Body doubling',
  description: 'See which friends are learning right now, and sit down next to them.',
  robots: { index: false },
};

export default async function BodyDoublingPage() {
  const user = await socialUser();
  if (!user) redirect(creationSignInUrl('/body-doubling'));
  // If the database is down the browser asks /api/social itself and can offer a retry.
  const initial = await loadBodyDoubling(user.id, await timeZoneOf()).catch((error: unknown) => {
    console.error('[BodyDoubling] page failed:', error);
    return undefined;
  });
  return <BodyDoubling initial={initial} />;
}
