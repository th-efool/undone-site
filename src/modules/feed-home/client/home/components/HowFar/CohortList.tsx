'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Search, SlidersHorizontal } from 'lucide-react';
import { PaperSheet } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { getCohortHref } from '@/src/client/navigation/cohortLinks';
import type { ActiveCohort, CompletedCourse } from '../../models';
import { idOf, isPausedNow, pausedLabel } from './words';
import styles from './CohortList.module.css';

const MANY = 8;

/** Everything they follow, when it no longer fits into the picture. */
export function CohortList({ items, finished, pending, onGoOn, onSettings, onClose }: {
  items: ActiveCohort[]; finished: CompletedCourse[]; pending?: boolean; onGoOn: (id: string) => Promise<void>; onSettings: (id: string) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const fits = <T extends { title: string }>(list: T[]) => (needle ? list.filter(({ title }) => title.toLowerCase().includes(needle)) : list);
  const going = fits(items.filter((cohort) => !isPausedNow(cohort)));
  const paused = fits(items.filter(isPausedNow));
  const done = fits(finished);
  const row = (cohort: ActiveCohort | CompletedCourse, state: 'going' | 'paused' | 'finished') => (
    <li key={idOf(cohort)}>
      <Link href={getCohortHref(idOf(cohort))}>
        <Image src={cohort.thumbnail || '/images/landing/screen.webp'} alt="" width={96} height={120} unoptimized />
        <span><b>{cohort.title}</b>{state === 'paused' ? <small>{pausedLabel((cohort as ActiveCohort).pausedUntil)}</small> : !!cohort.learned?.pieces && <small>{cohort.learned.pieces.toLocaleString('en-GB')} {cohort.learned.pieces === 1 ? 'piece' : 'pieces'}</small>}</span>
      </Link>
      {state === 'paused' && <button type="button" className={styles.go} disabled={pending} onClick={() => void onGoOn(idOf(cohort))}>Go on</button>}
      {state !== 'finished' && <button type="button" className={styles.settings} aria-label={`Settings for ${cohort.title}`} title="Settings" onClick={() => onSettings(idOf(cohort))}><SlidersHorizontal aria-hidden="true" /></button>}
    </li>
  );
  return (
    <PaperSheet title="Your cohorts" onClose={onClose}>
      {items.length + finished.length > MANY && <label className={styles.search}><Search aria-hidden="true" /><input type="search" aria-label="Search your cohorts" placeholder="Search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>}
      {going.length > 0 && <ul className={styles.list} aria-label="Going">{going.map((cohort) => row(cohort, 'going'))}</ul>}
      {paused.length > 0 && <section className={styles.part}><h3>Paused</h3><ul className={styles.list}>{paused.map((cohort) => row(cohort, 'paused'))}</ul></section>}
      {done.length > 0 && <section className={styles.part}><h3>Finished</h3><ul className={styles.list}>{done.map((cohort) => row(cohort, 'finished'))}</ul></section>}
      {going.length + paused.length + done.length === 0 && <p>No cohort by that name.</p>}
    </PaperSheet>
  );
}
