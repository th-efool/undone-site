'use client';

import { Archives } from '@/src/modules/notes/shared/archives/Archives';
import { Events } from '@/src/modules/studyroom/shared/events';
import { HallOfFame } from './HallOfFame';
import { useCohortViewer } from './useCohortViewer';
import styles from './Inside.module.css';

/** The tabs that belong to the people in the cohort. */
export function Inside({ cohortId, tab }: { cohortId: string; tab: 'events' | 'archives' | 'hall-of-fame' }) {
  const { viewer, isLoading, isError } = useCohortViewer(cohortId);
  if (isLoading) return <div className={styles.waiting} role="status" aria-label="Loading" />;
  if (isError) return <p className={styles.line}>This didn’t load. Try again in a moment.</p>;
  if (!viewer?.inside) return <p className={styles.line}>For the people in this cohort.</p>;
  const { guest } = viewer.inside;
  return (
    <div className={styles.inside}>
      {tab === 'events' && <Events cohortId={cohortId} guest={guest} />}
      {tab === 'archives' && <Archives cohortId={cohortId} guest={guest} runs={viewer.isCreator || viewer.role === 'MODERATOR'} />}
      {tab === 'hall-of-fame' && <HallOfFame cohortId={cohortId} guest={guest} />}
    </div>
  );
}
