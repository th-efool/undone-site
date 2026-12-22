'use client';

import { byLearners, type MapCohort } from '../../lib/catalog';
import { CohortTile } from './CohortTile';
import { TornEdge } from './TornEdge';
import styles from './Town.module.css';

/** The three most-joined cohorts, on billboards over the rooftops. Needs somebody besides the creator to have joined. */
export function Town({ cohorts }: { cohorts: MapCohort[] }) {
  const popular = byLearners(cohorts).filter((cohort) => cohort.learners > 1).slice(0, 3);
  if (!popular.length) return null;

  return (
    <section className={styles.town} aria-labelledby="talk-heading">
      <TornEdge side="top" seed={7} />
      <svg className={styles.birds} viewBox="0 0 220 90" aria-hidden="true">
        <path d="M10 40q12-14 22 0q10-14 22 0M80 16q10-12 18 0q8-12 18 0M120 62q12-14 22 0q10-14 22 0M176 30q8-10 15 0q7-10 15 0" />
      </svg>
      <h2 id="talk-heading">Talk of <em>the town</em></h2>
      <ol className={styles.boards}>
        {popular.map((cohort) => (
          <li key={cohort.id} className={styles.board}>
            <CohortTile cohort={cohort} />
          </li>
        ))}
      </ol>
      <div className={styles.street} aria-hidden="true" />
      <TornEdge side="bottom" seed={19} />
    </section>
  );
}
