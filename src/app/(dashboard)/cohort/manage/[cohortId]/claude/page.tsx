import { permanentRedirect } from 'next/navigation';
import { managePath } from '@/src/modules/cohort/shared/manage';

/** Its first address, from when it was only for Claude. */
export default async function Page({ params }: { params: Promise<{ cohortId: string }> }) {
  permanentRedirect(managePath(decodeURIComponent((await params).cohortId), 'ai'));
}
