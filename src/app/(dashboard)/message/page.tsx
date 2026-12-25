import { redirect } from 'next/navigation';
import { SOCIAL_PATH } from '@/src/modules/messaging/shared/chat';

/** The messages page used to live here; old links keep what they ask for. `?community=<cohort>` opens the talk of that cohort. */
export default async function MessagePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = new URLSearchParams(Object.entries(await searchParams).flatMap(([key, value]) => [value ?? []].flat().map((one) => [key, one])));
  const cohortId = query.get('community');
  if (cohortId) {
    query.delete('community');
    query.set('cohort', cohortId);
  }
  redirect(query.size ? `${SOCIAL_PATH}?${query}` : SOCIAL_PATH);
}
