/* eslint-disable @next/next/no-img-element */
'use client';

import type { CSSProperties } from 'react';
import Link from 'next/link';
import { getCohortHref } from '@/src/client/navigation/cohortLinks';
import { learnersLabel, sizeLabel, type MapCohort } from '../../lib/catalog';
import { CohortTile } from './CohortTile';
import { Cover } from './Cover';
import styles from './Results.module.css';

/** x %, y px, diameter px. The best match is first, biggest and closest to the sun. */
const ORBITS = [[24, 330, 250], [43, 190, 150], [52, 500, 170], [65, 240, 132], [76, 490, 124], [87, 210, 112]];

export function Results({ cohorts, asked }: { cohorts: MapCohort[]; asked: string }) {
  if (!cohorts.length) {
    return (
      <div className={styles.empty}>
        <img src="/images/explore/world/island.webp" alt="" />
        <h2>{asked ? `“${asked}”` : 'That'} is not on the map <em>yet</em></h2>
        <Link href="/quest/start" className={styles.pill}>Make it yourself</Link>
      </div>
    );
  }
  return (
    <div className={styles.results}>
      <p className={styles.count} role="status">{cohorts.length} {cohorts.length === 1 ? 'cohort' : 'cohorts'}{asked && ` for “${asked}”`}</p>
      <div className={styles.system}>
        <img className={styles.sun} src="/images/explore/world/sun-half.webp" alt="" />
        <svg className={styles.orbits} viewBox="0 0 1440 700" preserveAspectRatio="none" aria-hidden="true">
          {[430, 560, 700, 850, 1010, 1180].map((r) => <ellipse key={r} cx="-60" cy="350" rx={r} ry={r * 0.72} />)}
        </svg>
        <ol>
          {cohorts.slice(0, ORBITS.length).map((cohort, index) => {
            const [x, y, size] = ORBITS[index];
            return (
              <li key={cohort.id} style={{ '--x': `${x}%`, '--y': `${y}px`, '--s': `${size}px`, '--d': `${index * 80}ms` } as CSSProperties}>
                <Link href={getCohortHref(cohort.id)} prefetch={false}>
                  <Cover cohort={cohort} className={styles.planet} />
                  <span className={styles.caption}>
                    <strong>{cohort.title}</strong>
                    <small>{sizeLabel(cohort)}</small>
                    <small>{[learnersLabel(cohort), cohort.creator?.name].filter(Boolean).join(' · ')}</small>
                  </span>
                  {index === 0 && <span className={styles.pill}>Take a look</span>}
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
      {cohorts.length > ORBITS.length && <div className={styles.rest}>{cohorts.slice(ORBITS.length).map((cohort) => <CohortTile key={cohort.id} cohort={cohort} />)}</div>}
    </div>
  );
}
