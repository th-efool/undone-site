'use client';

import { useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import { Layers, Mountain, Play, SlidersHorizontal } from 'lucide-react';
import { LearningPromptBar } from '@/src/client/components/global/LearningPromptBar';
import { LoadingScreen } from '@/src/client/components/global/LoadingScreen/LoadingScreen';
import { PullSheet } from '@/src/client/mobile/components/PullSheet/PullSheet';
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

type Sheet = 'cohorts' | 'week' | 'journeys' | 'channel';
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

/** Home on a phone has the purpose of the page on computers: ask for something new, see how far you came. Lists open when asked for. */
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
      <LoadingScreen />
      <header className={styles.top}>
        <div>
          <h1>{greeting}{firstName ? `, ${firstName}` : ''}</h1>
          <p>{date}</p>
        </div>
        <AccountButton />
      </header>

      <section className={styles.ask} aria-label="Learn something new">
        <p className={styles.headline}>A little <em>curiosity</em> goes a long way.</p>
        <LearningPromptBar slim placeholder="What do you want to learn?" />
      </section>

      {home.progress && shows.showProgressHero && (
        <div className={styles.progress}><ProgressHero progress={home.progress} hasCohorts={active.length > 0} look={look} /></div>
      )}
      <WeekStrip onOpen={() => setSheet('week')} />

      <nav className={styles.chips} aria-label="More of Home">
        {shows.showCohorts && cohorts.length + home.recentlyCompleted.length > 0 && <button type="button" onClick={() => setSheet('cohorts')}><Layers size={17} aria-hidden="true" />All cohorts</button>}
        {shows.showJourneys && journeys.length > 0 && <button type="button" onClick={() => setSheet('journeys')}><Mountain size={17} aria-hidden="true" />How far</button>}
        <button type="button" onClick={() => setSheet('channel')}><Play size={15} aria-hidden="true" />Tune feed</button>
        <button type="button" onClick={onCustomise}><SlidersHorizontal size={16} aria-hidden="true" />Customise</button>
      </nav>

      {shows.showStudyRooms && <HomeStudyRooms />}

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
