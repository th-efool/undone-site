/* eslint-disable @next/next/no-img-element */
'use client';

import { useState } from 'react';
import { tallCovers, wideCovers, type MapCohort } from '../../lib/catalog';
import styles from './Cover.module.css';

/** One picture from a list of sources, best first. Moves on to the next source if one is missing. */
export function Picture({ sources, className }: { sources: string[]; className?: string }) {
  const [step, setStep] = useState(0);
  const next = () => setStep((current) => Math.min(current + 1, sources.length - 1));
  // For a size it does not have, YouTube sends a grey 120px placeholder instead of an error.
  const check = (image: HTMLImageElement | null) => {
    if (image?.complete && image.naturalWidth > 0 && image.naturalWidth <= 120) next();
  };
  return (
    <span className={`${styles.cover} ${className ?? ''}`}>
      <img
        key={step} ref={check} src={sources[step]} alt="" loading="lazy" decoding="async" draggable={false}
        onLoad={(event) => check(event.currentTarget)} onError={next}
      />
    </span>
  );
}

/** A cohort's cover, in the version that fits the frame. */
export function Cover({ cohort, wide, className }: { cohort: MapCohort; wide?: boolean; className?: string }) {
  return <Picture sources={wide ? wideCovers(cohort) : tallCovers(cohort)} className={className} />;
}
