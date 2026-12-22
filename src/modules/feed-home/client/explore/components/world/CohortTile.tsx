/* eslint-disable @next/next/no-img-element */
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ProviderBadge } from '@/src/client/components/global/ProviderBadge';
import { getAvatarSlice } from '@/src/client/mock/avatars';
import { getCohortHref } from '@/src/client/navigation/cohortLinks';
import { crowdLabel, lengthLabel, type MapCohort } from '../../lib/catalog';
import { Cover } from './Cover';
import styles from './CohortTile.module.css';

const FACES = 3;

/** Learners without a photo of their own get one of the app's avatars, always the same ones for a cohort. */
export function Faces({ cohort }: { cohort: MapCohort }) {
  const [broken, setBroken] = useState<string[]>([]);
  const photos = cohort.faces.filter((src) => !broken.includes(src));
  const spare = getAvatarSlice(Math.min(FACES, cohort.learners) - photos.length, cohort.seed);
  return (
    <span className={styles.faces}>
      {[...photos, ...spare].map((src) => (
        <img key={src} src={src} alt="" width={28} height={28} loading="lazy" draggable={false} onError={() => setBroken((list) => [...list, src])} />
      ))}
    </span>
  );
}

/** The card for a cohort somebody made: the cover stays clear, and the words sit in the dark strip below it. */
export function CohortTile({ cohort, badge }: { cohort: MapCohort; badge?: string }) {
  const length = lengthLabel(cohort.minutes);
  return (
    <Link href={getCohortHref(cohort.id)} prefetch={false} draggable={false} className={styles.tile}>
      <Cover cohort={cohort} wide className={styles.cover} />
      <span className={styles.shade} />
      <span className={styles.pills}>
        {badge && <span>{badge}</span>}
        {length && <span className={styles.length}>{length}</span>}
      </span>
      <span className={styles.bottom}>
        <strong className={styles.title}>{cohort.title}</strong>
        <span className={styles.footer}>
          {cohort.youtube
            ? <ProviderBadge provider="youtube" label="Imported from" className={styles.source} />
            : cohort.creator && <span className={styles.source}>by {cohort.creator.name}</span>}
          <span className={styles.crowd}><Faces cohort={cohort} />{crowdLabel(cohort)}</span>
        </span>
      </span>
    </Link>
  );
}
