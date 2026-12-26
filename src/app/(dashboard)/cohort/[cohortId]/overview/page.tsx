import { notFound } from 'next/navigation';
import { Questline } from '@/src/modules/cohort/client/cohort/Questline';
import { buildCohortJsonLd, buildCohortMetadata, NOINDEX_METADATA, serializeJsonLd } from '@/src/modules/cohort/server/cohort/cohort-seo-render';
import { getPublicCohort } from '@/src/modules/cohort/server/cohort/public-cohort';
import { visibleCohort } from '@/src/modules/cohort/server/cohort/visible-cohort';

type Props = { params: Promise<{ cohortId: string }> };

export async function generateMetadata({ params }: Props) {
  const pub = await getPublicCohort((await params).cohortId);
  return pub ? buildCohortMetadata(pub.row, pub.seo) : NOINDEX_METADATA;
}

export default async function OverviewPage({ params }: Props) {
  const { cohortId } = await params;
  const [cohort, pub] = await Promise.all([visibleCohort(cohortId), getPublicCohort(cohortId)]);
  if (!cohort) notFound();
  return (
    <>
      {pub && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(buildCohortJsonLd(pub.row, pub.seo)) }} />}
      <Questline cohort={cohort} />
    </>
  );
}
