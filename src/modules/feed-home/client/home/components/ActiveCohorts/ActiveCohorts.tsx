'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Check, Search, X } from 'lucide-react';
import { getCohortHref } from '@/src/client/navigation/cohortLinks';
import type { ActiveCohort, CompletedCourse, LearningSchedule } from '../../models';
import { SaveRefused } from '../../hooks/useHome';
import { SubscribedCohortCard, isPausedNow } from './SubscribedCohortCard';
import { useCardDrag } from './useCardDrag';
import cardStyles from './SubscribedCohortCard.module.css';
import styles from './ActiveCohorts.module.css';

/** One row on a computer. Everything else waits behind "Show all". */
const ROW = 6;

export interface CohortLearningSettings {
  dailyGoalMinutes: number;
  schedule: LearningSchedule;
  orderStyle: NonNullable<ActiveCohort['orderStyle']>;
}

export interface ActiveCohortsProps {
  items: ActiveCohort[];
  finished?: CompletedCourse[];
  initialTab?: Tab;
  mutationPending?: boolean;
  onPause(cohortId: string, pausedUntil?: Date): void | Promise<void>;
  onResume(cohortId: string): void | Promise<void>;
  onSave(cohortId: string, settings: CohortLearningSettings): Promise<void>;
  onDelete(cohortId: string): Promise<void>;
}

type Tab = 'active' | 'paused' | 'finished';
const EMPTY: Record<Tab, string> = {
  active: 'Nothing on the go right now.',
  paused: 'Nothing paused. Pause a cohort and it waits here.',
  finished: 'Nothing finished yet.',
};

const idOf = (cohort: { id: string; cohortId?: string }) => cohort.cohortId || cohort.id;

export function ActiveCohorts({
  items, finished = [], initialTab, mutationPending, onPause, onResume, onSave, onDelete,
}: ActiveCohortsProps) {
  const active = items.filter((cohort) => !isPausedNow(cohort));
  const paused = items.filter(isPausedNow);
  const counts: Record<Tab, number> = { active: active.length, paused: paused.length, finished: finished.length };
  const autoTab: Tab = active.length ? 'active' : paused.length ? 'paused' : finished.length ? 'finished' : 'active';
  const [tab, setTab] = useState<Tab>(initialTab && counts[initialTab] > 0 ? initialTab : autoTab);
  const [showAll, setShowAll] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [query, setQuery] = useState('');
  // Keep places for this visit, so a paused cohort comes back to where it was.
  const [firstOrder] = useState(() => new Map(items.map((cohort, index) => [idOf(cohort), index])));

  const isFinished = tab === 'finished';
  const placeOf = (cohort: ActiveCohort) => firstOrder.get(idOf(cohort)) ?? Infinity;
  const learning = [...(tab === 'paused' ? paused : active)].sort((a, b) => (placeOf(a) === placeOf(b) ? 0 : placeOf(a) - placeOf(b)));
  const total = isFinished ? finished.length : learning.length;
  const needle = isSearching ? query.trim().toLowerCase() : '';
  const visible = <T extends { title: string; provider?: string }>(cohorts: T[]) => (
    needle ? cohorts.filter(({ title, provider }) => `${title} ${provider ?? ''}`.toLowerCase().includes(needle))
      : showAll ? cohorts : cohorts.slice(0, ROW)
  );
  const shownLearning = isFinished ? [] : visible(learning);
  const shownFinished = isFinished ? visible(finished) : [];

  // A card can be picked up and dropped on the other tab: that pauses it, or goes on with it.
  const otherTab = useRef<HTMLButtonElement>(null);
  const [refused, setRefused] = useState('');
  const drag = useCardDrag({
    target: () => otherTab.current,
    disabled: mutationPending || isFinished,
    onDrop: async (index) => {
      const cohort = shownLearning[index];
      if (!cohort) return;
      setRefused('');
      try { await (tab === 'paused' ? onResume(idOf(cohort)) : onPause(idOf(cohort))); }
      catch (error) { setRefused(error instanceof SaveRefused ? error.message : 'Could not save this change. Please try again.'); }
    },
  });

  const changeTab = (next: typeof tab) => {
    setTab(next);
    setShowAll(false);
    setIsSearching(false);
    setQuery('');
  };

  return (
    <section className={styles.section} aria-labelledby="your-cohorts">
      <div className={styles.header}>
        <h2 id="your-cohorts">Your cohorts</h2>
        <div className={styles.tabs}>
          {([['active', 'Active'], ['paused', 'Paused'], ['finished', 'Finished']] as const).map(([id, name]) => (
            <button key={id} ref={id === (tab === 'paused' ? 'active' : 'paused') ? otherTab : undefined} type="button" aria-pressed={tab === id} onClick={() => changeTab(id)}>{name} <span>{counts[id]}</span></button>
          ))}
        </div>
        {refused && <span role="alert" className={styles.refused}>{refused}</span>}
        {mutationPending && <span role="status" className="sr-only">Saving changes…</span>}
        {total > ROW && (
          <div className={styles.tools}>
            {isSearching ? (
              <span className={styles.search}>
                <Search size={16} aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search cohorts"
                  placeholder="Search your cohorts"
                  autoFocus
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Escape') { setIsSearching(false); setQuery(''); } }}
                />
                <button type="button" aria-label="Close search" onClick={() => { setIsSearching(false); setQuery(''); }}>
                  <X size={16} aria-hidden="true" />
                </button>
              </span>
            ) : (
              <button type="button" className={styles.searchButton} aria-label="Search your cohorts" onClick={() => setIsSearching(true)}>
                <Search size={18} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      {total === 0 ? (
        <p className={styles.empty}>{EMPTY[tab]}{tab === 'active' && <> <Link href="/explore">Discover cohorts</Link></>}</p>
      ) : shownLearning.length + shownFinished.length === 0 ? (
        <p className={styles.empty}>No matching cohorts found.</p>
      ) : (
        <div className={styles.grid} {...drag}>
          {shownLearning.map((cohort) => (
            <SubscribedCohortCard
              key={idOf(cohort)}
              cohort={cohort}
              disabled={mutationPending}
              onPause={(until) => onPause(idOf(cohort), until)}
              onResume={() => onResume(idOf(cohort))}
              onSave={(settings) => onSave(idOf(cohort), settings)}
              onDelete={() => onDelete(idOf(cohort))}
            />
          ))}
          {shownFinished.map((cohort) => (
            <article key={idOf(cohort)} className={cardStyles.card}>
              <div className={cardStyles.imageWrapper}>
                <Image src={cohort.thumbnail} alt="" fill sizes="(max-width: 768px) 104px, 220px" className={cardStyles.image} />
                <span className={styles.finishedTick} aria-hidden="true"><Check size={15} strokeWidth={3} /></span>
              </div>
              <Link href={getCohortHref(idOf(cohort))} className={cardStyles.cardLink} aria-label={`Open ${cohort.title}`} />
              <div className={cardStyles.text}>
                <h3 className={cardStyles.title} title={cohort.title}>{cohort.title}</h3>
                <p className={cardStyles.meta}>Finished</p>
              </div>
            </article>
          ))}
        </div>
      )}

      {total > ROW && !needle && (
        <button type="button" className={styles.showAll} aria-expanded={showAll} onClick={() => setShowAll((open) => !open)}>
          {showAll ? 'Show less' : `Show all ${total}`}
        </button>
      )}
    </section>
  );
}
