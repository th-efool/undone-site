import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { join } from '@/src/modules/notes/server/sharing/sharing';
import { joinPath, sharedPath } from '@/src/modules/notes/shared/sharing';
import { socialUser } from '@/src/modules/social/server/session';

// The link is a key: nothing it leads to is told where the reader came from.
export const metadata: Metadata = { title: 'Shared note', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** Where the link in an invitation leads: into the note, after signing in with any account. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const me = await socialUser();
  if (!me || me.guest) redirect(creationSignInUrl(joinPath(token)));
  const id = await join(me, token);
  if (!id) notFound();
  redirect(sharedPath(id));
}
