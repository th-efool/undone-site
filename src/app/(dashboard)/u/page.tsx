import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { socialUser } from '@/src/modules/social/server/session';
import { pageOf } from '@/src/modules/social/shared/people-ui/api';

export const metadata: Metadata = { title: 'Your profile', robots: { index: false } };

/** My own page. Whoever has no username yet goes by their id, and is asked to pick one there. */
export default async function MyPage() {
  const user = await socialUser();
  if (!user) redirect(creationSignInUrl('/u'));
  redirect(pageOf({ id: user.id, username: (await prisma.user.findUnique({ where: { id: user.id }, select: { username: true } }))?.username ?? null }));
}
