import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { SharedNotePage } from '@/src/modules/notes/client/sharing/SharedNotePage';
import { sharedHead } from '@/src/modules/notes/server/sharing/sharing';
import { sharedPath, shownTitle } from '@/src/modules/notes/shared/sharing';
import { socialUser } from '@/src/modules/social/server/session';

// In its own route group, because `notes/loading.tsx` opens the reader's own notes.
type Props = { params: Promise<{ id: string }> };

/** Asked once for the title and the page together. */
const load = cache(async (id: string) => {
  const me = await socialUser();
  return { me, head: await sharedHead(me, id) };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { head } = await load((await params).id);
  return { title: head ? shownTitle(head) : 'Note', robots: { index: false, follow: false } };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  const { me, head } = await load(id);
  if (!head) {
    if (!me) redirect(creationSignInUrl(sharedPath(id)));
    notFound();
  }
  return <SharedNotePage key={head.id} head={head} me={me} />;
}
