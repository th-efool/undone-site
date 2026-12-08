import React from 'react';
import { Archives } from '@/src/modules/cohort/client/cohort';
import { notFound } from 'next/navigation';
import { mapDbCohortToUiCohort } from '@/src/server/infrastructure/db/postgres/mappers/cohortMapper';
import { getPrivateCohortContext } from '../privateCohortCache';

export async function PrivateArchives({ cohortId }: { cohortId: string }) {
  const { dbCohort } = await getPrivateCohortContext(cohortId);
  if (!dbCohort) {
    notFound();
  }
  const uiCohort = mapDbCohortToUiCohort(dbCohort);
  return <Archives cohortId={cohortId} cohort={uiCohort} />;
}
