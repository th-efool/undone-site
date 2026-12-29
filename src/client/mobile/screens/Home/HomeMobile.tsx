'use client';

import { useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUp, Layers, Mountain, Play, SlidersHorizontal } from 'lucide-react';
import { LearningPromptBar } from '@/src/client/components/global/LearningPromptBar';
import { Deck } from '@/src/client/mobile/components/Deck/Deck';
import { PaperCard } from '@/src/client/mobile/components/Deck/PaperCard';
import { PullSheet } from '@/src/client/mobile/components/PullSheet/PullSheet';
import { getCohortHref } from '@/src/client/navigation/cohortLinks';
import { ActiveCohorts } from '@/src/modules/feed-home/client/home/components/ActiveCohorts/ActiveCohorts';
import { ChannelHub } from '@/src/modules/feed-home/client/home/components/ChannelHub/ChannelHub';
import { CohortJourneys } from '@/src/modules/feed-home/client/home/components/CohortJourneys/CohortJourneys';
import { greetingNow } from '@/src/modules/feed-home/client/home/components/HomeHero/HomeHero';
import { HomeStudyRooms } from '@/src/modules/feed-home/client/home/components/HomeStudyRooms';
import { ProgressHero } from '@/src/modules/feed-home/client/home/components/ProgressHero/ProgressHero';
import type { Look } from '@/src/modules/feed-home/client/home/components/ProgressHero/progressLook';
import type { useHome } from '@/src/modules/feed-home/client/home/hooks/useHome';
import type { ActiveCohort } from '@/src/modules/feed-home/client/home/models';
import type { HomePreferences } from '@/src/shared/preferences/contracts';
import { AccountButton } from './components/AccountButton';
import { WeekStrip } from './components/WeekStrip';
import styles from './HomeMobile.module.css';

const UpcomingEvents = dynamic(() => import('@/src/client/components/global/UpcomingEvents').then((file) => file.UpcomingEvents), { ssr: false });

type Sheet = 'ask' | 'cohorts' | 'week' | 'journeys' | 'channel';
const never = () => () => {};
const today = () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

interface HomeMobileProps {
  home: ReturnType<typeof useHome>;
  cohorts: ActiveCohort[];
  shows: HomePreferences;
  look?: Look;
  userName?: string;
  onCustomise: () => void;
}

/** Home on a phone: what to go on with lies on top, one throw away from the next. Lists and settings come up when asked for. */
export function HomeMobile({ home, cohorts, shows, look, userName, onCustomise }: HomeMobileProps) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const close = () => setSheet(null);
  const greeting = useSyncExternalStore(never, greetingNow, () => 'Hello');
  const date = useSyncExternalStore(never, today, () => '');
  const firstName = userName?.trim().split(/\s+/)[0];
  const active = home.activeCohorts;
  const activeIds = new Set(active.map((cohort) => cohort.cohortId || cohort.id));
  const journeys = home.progress?.journeys.filter((journey) => activeIds.has(journey.id)) ?? [];

  return (
    <main className={styles.page}>
      <header className={styles.top}>
        <div>
          <h1>{greeting}{firstName ? <>, <em>{firstName}</em></> : ''}</h1>
          <p>{date}</p>
        </div>
        <AccountButton />
      </header>

      {active.length > 0 ? (
        <Deck items={active} keyOf={(cohort) => cohort.cohortId || cohort.id} label="Go on with">
          {(cohort) => <ContinueCard cohort={cohort} index={active.indexOf(cohort)} />}
        </Deck>
      ) : (
        <Link href="/explore" className={styles.nothing}>
          <Image src="/images/explore/world/o-globe.webp" alt="" width={120} height={120} unoptimized />
          <span><strong>Where to first?</strong>Spin the world and pick something to learn.</span>
        </Link>
      )}

      <nav className={styles.chips} aria-label="More of Home">
        {shows.showCohorts && cohorts.length + home.recentlyCompleted.length > 0 && <button type="button" onClick={() => setSheet('cohorts')}><Layers size={17} aria-hidden="true" />All cohorts</button>}
        {shows.showJourneys && journeys.length > 0 && <button type="button" onClick={() => setSheet('journeys')}><Mountain size={17} aria-hidden="true" />How far</button>}
        <button type="button" onClick={() => setSheet('channel')}><Play size={15} aria-hidden="true" />Tune feed</button>
        <button type="button" onClick={onCustomise}><SlidersHorizontal size={16} aria-hidden="true" />Customise</button>
      </nav>

      <WeekStrip onOpen={() => setSheet('week')} />

      {home.progress && shows.showProgressHero && (
        <div className={styles.progress}><ProgressHero progress={home.progress} hasCohorts={active.length > 0} look={look} /></div>
      )}
      {shows.showStudyRooms && <HomeStudyRooms />}

      <div className={styles.ask}>
        <button type="button" onClick={() => setSheet('ask')}>What do you want to learn?<span><ArrowUp size={19} strokeWidth={2.4} aria-hidden="true" /></span></button>
      </div>

      {sheet === 'ask' && <PullSheet title="What do you want to learn?" onClose={close}><LearningPromptBar slim placeholder="Say it in your own words" /></PullSheet>}
      {sheet === 'week' && <PullSheet title="Your days" onClose={close}><UpcomingEvents variant="light" /></PullSheet>}
      {sheet === 'journeys' && <PullSheet title="How far you’ve come" onClose={close}><div className={styles.titled}><CohortJourneys journeys={journeys} /></div></PullSheet>}
      {sheet === 'channel' && <PullSheet title="Your feed" onClose={close}><ChannelHub /></PullSheet>}
      {sheet === 'cohorts' && (
        <PullSheet title="All cohorts" tall onClose={close}>
          <div className={styles.titled}><ActiveCohorts
            items={cohorts}
            finished={home.recentlyCompleted}
            initialTab={shows.defaultTab}
            mutationPending={home.mutationPending}
            onPause={home.actions.pauseActiveCohort}
            onResume={home.actions.resumePausedCohort}
            onSave={home.actions.saveLearningSettings}
            onDelete={home.actions.removeSubscribedCohort}
          /></div>
        </PullSheet>
      )}
    </main>
  );
}

function ContinueCard({ cohort, index }: { cohort: ActiveCohort; index: number }) {
  const id = cohort.cohortId || cohort.id;
  const percent = Math.max(0, Math.min(100, cohort.progressPercent || 0));
  const { lessonsDone, lessonsTotal } = cohort;
  const lessons = lessonsTotal === undefined ? `${percent}%`
    : `${lessonsDone ? `${lessonsDone} of ` : ''}${lessonsTotal} lesson${lessonsTotal === 1 ? '' : 's'}`;
  return (
    <PaperCard
      title={cohort.title} href={getCohortHref(id)} index={index} meta={lessons} percent={percent}
      picture={cohort.thumbnail && (
        <>
          <Image className={styles.behind} src={cohort.thumbnail} alt="" fill sizes="64px" draggable={false} />
          <Image className={styles.whole} src={cohort.thumbnail} alt="" fill sizes="(max-width: 768px) 100vw, 480px" priority={index === 0} draggable={false} />
        </>
      )}
      action={(
        <Link href={`/play?cohort=${encodeURIComponent(id)}`} className={styles.go} aria-label={`${lessonsDone ? 'Continue' : 'Start'} ${cohort.title}`} draggable={false}>
          <Play size={24} fill="currentColor" aria-hidden="true" />
        </Link>
      )}
    />
  );
}
