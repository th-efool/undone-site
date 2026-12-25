import { permanentRedirect } from 'next/navigation';

/** The questline is what a cohort opens on; old links still find it. */
export default async function OldQuestline({ params }: { params: Promise<{ cohortId: string }> }) {
  permanentRedirect(`/cohort/${(await params).cohortId}/overview`);
}
