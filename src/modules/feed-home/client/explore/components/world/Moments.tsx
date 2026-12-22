/* eslint-disable @next/next/no-img-element */
'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import type { ExploreBite } from '@/src/modules/feed-home/shared/explore/contracts';
import type { MapCohort } from '../../lib/catalog';
import { shuffleBites } from '../../lib/moments';
import styles from './Moments.module.css';

// The order is random, so the server cannot draw it.
const Gallery = dynamic(() => import('./Gallery').then((file) => file.Gallery), {
  ssr: false,
  loading: () => <div className={styles.waiting} />,
});

/** Random short moments from public cohorts, hung in the town's gallery. A new order on every visit. */
export function Moments({ bites, cohorts }: { bites: ExploreBite[]; cohorts: MapCohort[] }) {
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const moments = useMemo(() => shuffleBites(bites, seed), [bites, seed]);
  if (!moments.length) return null;
  return (
    <section className={styles.section} aria-labelledby="moments-heading">
      <div className={styles.room}>
        <h2 id="moments-heading">Fall into <em>something.</em></h2>
        <p className={styles.lead}>Random moments from different cohorts. Swipe until one grabs you.</p>
        <Gallery bites={moments} cohorts={cohorts} />
        <img className={styles.people} src="/images/explore/world/gallery.webp" alt="" width={1536} height={394} loading="lazy" />
      </div>
    </section>
  );
}
