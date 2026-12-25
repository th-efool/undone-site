import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { SOCIAL_PATH } from '@/src/modules/messaging/shared/chat';
import { FriendInvite } from '@/src/modules/social/client/FriendInvite';
import { loadFriendInvite } from '@/src/modules/social/server/load';
import { socialUser } from '@/src/modules/social/server/session';

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const friend = await loadFriendInvite((await params).code);
  const title = friend ? `Learn next to ${friend.name}` : 'Invite';
  const description = 'You each learn your own thing. It’s just easier with somebody next to you.';
  return { title, description, robots: { index: false }, openGraph: { title, description, siteName: 'Undone' } };
}

export default async function Friend({ params }: Props) {
  const { code } = await params;
  const [friend, user] = await Promise.all([loadFriendInvite(code), socialUser()]);
  if (!friend) notFound();
  if (friend.id === user?.id) redirect(SOCIAL_PATH);
  return <FriendInvite code={code} friend={friend} isLoggedIn={!!user} />;
}
