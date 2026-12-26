'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { MapCohort } from '../../lib/catalog';
import { firstSpot, monthLabel, toSpots, type Spot } from '../../lib/suitcase';
import type { Topic } from '@/src/modules/feed-home/shared/explore/topics';
import { useTrips } from '../../hooks/useTrips';
import { CohortTile } from './CohortTile';
import { Label, LabelDefs } from './Label';
import styles from './Suitcase.module.css';

const TILES = 2;

function status({ earned, current, cohorts }: Spot): string {
  if (earned) return `on your suitcase since ${monthLabel(earned.finishedAt!)}`;
  if (current) return `${current.done} of ${current.total} lessons done`;
  return cohorts.length ? `${cohorts.length} ${cohorts.length === 1 ? 'cohort' : 'cohorts'}` : 'no cohorts yet';
}

function How({ earned, current, cohorts }: Spot) {
  if (earned) return <>On your suitcase since {monthLabel(earned.finishedAt!)}, for finishing <b>{earned.title}</b>.</>;
  if (current) return <>You are {current.done} of {current.total} lessons into <b>{current.title}</b>. Finish it and this label is yours.</>;
  if (!cohorts.length) return <>Nobody has made a cohort here yet. Make one, finish it, and this label is yours.</>;
  return cohorts.length === 1 ? <>Finish this cohort and the label is yours.</> : <>Finish any one of these and the label is yours.</>;
}

/** The learner's suitcase: one label for every place on the globe, earned by finishing a cohort about it. */
export function Suitcase({ cohorts, onPick }: { cohorts: MapCohort[]; onPick: (topic: Topic) => void }) {
  const { trips, isError, retry } = useTrips();
  const [picked, setPicked] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const spots = useMemo(() => toSpots(cohorts, trips), [cohorts, trips]);
  const spot = spots.find(({ topic }) => topic.id === picked) ?? firstSpot(spots, cohorts);
  const count = spots.filter(({ earned }) => earned).length;

  const pick = (id: string) => {
    setPicked(id);
    // On a phone the answer appears below the suitcase.
    requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'nearest' }));
  };

  return (
    <section className={styles.section} aria-labelledby="suitcase-heading">
      <LabelDefs />
      <div className={styles.room}>
        <div className={styles.head}>
          <div>
            <h2 id="suitcase-heading">Fill your <em>suitcase</em></h2>
            <p>Finish a cohort and its label goes on your suitcase.</p>
          </div>
          {isError
            ? <p className={styles.count} role="alert">Your labels did not load. <button type="button" onClick={retry}>Try again</button></p>
            : <p className={styles.count}><b>{count}</b> of {spots.length} places</p>}
        </div>
        <ul className={styles.case}>
          {spots.map((item) => (
            <li key={item.topic.id}>
              <button
                type="button" aria-pressed={item === spot} aria-label={`${item.topic.label} label, ${status(item)}`}
                data-empty={!item.earned && !item.current && !item.cohorts.length ? '' : undefined}
                onClick={() => pick(item.topic.id)}
              >
                <Label
                  topic={item.topic} pressed={!item.earned} note={item.earned ? monthLabel(item.earned.finishedAt!) : undefined}
                  progress={item.current ? item.current.done / item.current.total : 0}
                />
              </button>
            </li>
          ))}
        </ul>
        <div className={styles.panel} ref={panel} aria-live="polite">
          <div className={styles.about}>
            <span className={styles.big}><Label topic={spot.topic} note={spot.earned ? monthLabel(spot.earned.finishedAt!) : undefined} /></span>
            <div>
              <h3>{spot.topic.label}</h3>
              <p><How {...spot} /></p>
              {!spot.cohorts.length && !spot.earned && <Link href="/quest/start" className={styles.make}>Make it yourself</Link>}
            </div>
          </div>
          {spot.cohorts.length > 0 && (
            <div className={styles.tiles}>
              {spot.cohorts.slice(0, TILES).map((cohort) => <CohortTile key={cohort.id} cohort={cohort} />)}
              {spot.cohorts.length > TILES && (
                <button type="button" className={styles.all} onClick={() => onPick(spot.topic)}>See all {spot.cohorts.length}</button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
