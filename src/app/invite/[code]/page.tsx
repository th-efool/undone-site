import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { InvitePage } from '@/src/modules/cohort/client/cohort/invite/InvitePage';
import { getAudience, getInvitePreview } from '@/src/modules/cohort/server/cohort/inviteLink.service';
import { socialUser } from '@/src/modules/social/server/session';

type Props = { params: Promise<{ code: string }> };

/** The link's own card in a chat says who invited you; search engines never list it. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const preview = await getInvitePreview((await params).code);
  if (!preview) return { title: 'Invite', robots: { index: false } };
  const description = `${preview.creator.name} saved you a seat on Undone.`;
  return {
    title: preview.title, description, robots: { index: false },
    openGraph: { title: preview.title, description, siteName: 'Undone', ...(preview.cover ? { images: [preview.cover] } : {}) },
  };
}

export default async function Invite({ params }: Props) {
  const { code } = await params;
  const [preview, user] = await Promise.all([getInvitePreview(code), socialUser()]);
  if (!preview) notFound();
  const cohortUrl = `/cohort/${preview.id}/overview`;
  if (preview.isPublic) redirect(cohortUrl);
  // Outsiders have no audience to see here, so an answer means they are in already.
  if (user && await getAudience(user.id, preview.id)) redirect(cohortUrl);
  return <InvitePage code={code} preview={preview} isLoggedIn={!!user && !user.guest} isGuest={!!user?.guest} />;
}
