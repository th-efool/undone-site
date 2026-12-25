import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { ProfilePage } from '@/src/modules/social/client/people/ProfilePage';
import { loadMySettings, loadProfile } from '@/src/modules/social/server/profile';
import { socialUser } from '@/src/modules/social/server/session';
import { SEEN_AS, type SeenAs } from '@/src/modules/social/shared/people';

type Props = { params: Promise<{ username: string }>; searchParams: Promise<{ as?: string }> };

/** Asked once for the title and the page together. */
const load = cache(async (username: string, as?: SeenAs) => {
  const user = await socialUser();
  if (!user) redirect(creationSignInUrl(`/u/${username}`));
  return { me: user.id, guest: user.guest, profile: await loadProfile(user.id, decodeURIComponent(username), as) };
});
const read = async ({ params, searchParams }: Props) => {
  const { as } = await searchParams;
  return load((await params).username, as && Object.hasOwn(SEEN_AS, as) ? (as as SeenAs) : undefined);
};

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { profile } = await read(props);
  return { title: profile?.person.fullName ?? 'Nobody here', robots: { index: false } };
}

export default async function PersonPage(props: Props) {
  const { me, guest, profile } = await read(props);
  if (!profile) notFound();
  const mine = profile.person.id === me;
  const as = mine && profile.tie !== 'me' ? ((await props.searchParams).as as SeenAs) : undefined;
  return <ProfilePage key={profile.person.id + (as ?? '')} initial={profile} me={me} mine={mine && !guest ? await loadMySettings(me) : undefined} as={as} />;
}
