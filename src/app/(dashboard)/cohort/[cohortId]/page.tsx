import { permanentRedirect } from 'next/navigation';

export default async function CohortPage({ params }: { params: Promise<{ cohortId: string }> }) {
  const { cohortId } = await params;
  permanentRedirect(`/cohort/${cohortId}/overview`);
}
