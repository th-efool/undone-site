'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Compass, Play } from 'lucide-react';
import type { ActiveCohort } from '@/src/modules/feed-home/client/home/models';
import type { FeedResponse } from '@/src/modules/feed-home/shared/feed/feedRequest';
import { AccountButton } from './AccountButton';
import styles from './HomeHero.module.css';

interface HomeHeroProps {
  /** The learner's first subscribed cohort. Active cohorts are sorted before paused ones. */
  cohort?: ActiveCohort;
  isPaused: boolean;
  userName?: string;
  pending?: boolean;
  onResume(cohortId: string): Promise<void>;
}

function getGreeting(userName?: string) {
  const hour = new Date().getHours();
  const time = hour < 5 || hour >= 18 ? 'evening' : hour < 12 ? 'morning' : 'afternoon';
  const firstName = userName?.trim().split(/\s+/)[0];
  return `Good ${time}${firstName ? `, ${firstName}` : ''}`;
}

/** The item Play would open first for this cohort. Null on any failure: the hero then shows the cohort itself. */
async function getNextMoment(cohortId: string, signal: AbortSignal) {
  const params = new URLSearchParams({
    cohort: cohortId,
    limit: '1',
    timezoneOffset: String(new Date().getTimezoneOffset()),
  });
  try {
    const response = await fetch(`/api/feed?${params}`, { signal });
    return response.ok ? ((await response.json()) as FeedResponse).items[0] ?? null : null;
  } catch {
    return null;
  }
}

export function HomeHero({ cohort, isPaused, userName, pending, onResume }: HomeHeroProps) {
  const cohortId = cohort ? cohort.cohortId || cohort.id : '';
  const { data: moment, isLoading } = useQuery({
    queryKey: ['home', 'next-moment', cohortId],
    queryFn: ({ signal }) => getNextMoment(cohortId, signal),
    enabled: Boolean(cohort) && !isPaused,
    staleTime: 60_000,
  });

  const title = !cohort ? 'What will you learn first?' : moment?.chunkTitle || cohort.title;
  let meta = 'Tell us below and we will build a cohort around it.';
  if (cohort && isPaused) meta = 'Paused. Pick it up when you are ready.';
  else if (cohort) {
    meta = moment?.chunkOrder && moment.totalChunksInLesson
      ? [`Moment ${moment.chunkOrder} of ${moment.totalChunksInLesson}`, moment.chunkDuration].filter(Boolean).join(' • ')
      : cohort.progressPercent > 0 ? `${Math.round(cohort.progressPercent)}% complete` : 'Ready when you are';
  }

  const playParams = new URLSearchParams({ cohort: cohortId });
  if (moment) {
    playParams.set('lessonId', moment.lessonId);
    playParams.set('chunk', moment.chunkId);
  }

  return (
    <header className={styles.hero}>
      <Image
        src="/images/mobile/home/night-peaks.webp"
        alt=""
        width={526}
        height={466}
        unoptimized
        priority
        className={styles.art}
      />
      <div className={styles.topBar}>
        <span className={styles.wordmark}>Undone</span>
        <AccountButton />
      </div>
      <p className={styles.greeting}>{getGreeting(userName)}</p>
      {isLoading ? (
        <div className={styles.loading} role="status" aria-label="Loading your next moment" />
      ) : (
        <>
          <h1 className={styles.title} data-length={title.length > 60 ? 'long' : title.length > 34 ? 'medium' : undefined}>
            {title}
          </h1>
          <p className={styles.meta}>{meta}</p>
        </>
      )}
      {!cohort ? (
        <Link href="/explore" className={styles.action}>
          <Compass size={18} aria-hidden="true" />
          Browse cohorts
        </Link>
      ) : isPaused ? (
        <button
          type="button"
          className={styles.action}
          disabled={pending}
          onClick={() => void onResume(cohortId).catch(() => {})}
        >
          <Play size={16} fill="currentColor" aria-hidden="true" />
          Resume
        </button>
      ) : (
        <Link href={`/play?${playParams}`} className={styles.action} aria-label={`Continue ${cohort.title}`}>
          <Play size={16} fill="currentColor" aria-hidden="true" />
          {cohort.progressPercent > 0 || (moment?.chunkOrder ?? 1) > 1 ? 'Continue' : 'Start'}
        </Link>
      )}
    </header>
  );
}
