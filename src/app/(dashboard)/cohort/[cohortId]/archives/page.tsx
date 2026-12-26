import { Inside } from '@/src/modules/cohort/client/cohort/Inside';

export const metadata = { title: 'Archives', robots: { index: false, follow: true } };

export default async function Page({ params }: { params: Promise<{ cohortId: string }> }) {
  return <Inside cohortId={(await params).cohortId} tab="archives" />;
}
