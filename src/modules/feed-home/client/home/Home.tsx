'use client';

import { useRef } from 'react';
import { LearningPromptBar, type LearningPromptBarHandle } from '@/src/client/components/global/LearningPromptBar';
import { UpcomingEvents } from '@/src/client/components/global/UpcomingEvents';
import { ActiveCohorts } from './components/ActiveCohorts/ActiveCohorts';
import { ChannelHub } from './components/ChannelHub/ChannelHub';
import { CohortJourneys } from './components/CohortJourneys/CohortJourneys';
import { HomeHero } from './components/HomeHero/HomeHero';
import { HomeStudyRooms } from './components/HomeStudyRooms';
import { ProgressHero } from './components/ProgressHero/ProgressHero';
import { StartIdeas } from './components/StartIdeas/StartIdeas';
import { useHome } from './hooks/useHome';
import type { ActiveCohort, CompletedCourse, HomeProgress, PausedCohort } from './models';
import { getSubscribedCohorts } from './utils';
import styles from './Home.module.css';

/** One page for every screen size: phones get the same sections in the same order, stacked. */
export function Home(props: {
  activeCohorts?: ActiveCohort[];
  continueLater?: PausedCohort[];
  recentlyCompleted?: CompletedCourse[];
  progress?: HomeProgress;
  userName?: string;
}) {
  const home = useHome(props);
  const promptRef = useRef<LearningPromptBarHandle>(null);
  const cohorts = getSubscribedCohorts(home.activeCohorts, home.continueLater);
  const activeIds = new Set(home.activeCohorts.map((cohort) => cohort.cohortId || cohort.id));

  return (
    <div className={styles.home}>
      <div className={styles.pageGrid}>
        <main className={styles.leftCol}>
          <HomeHero userName={props.userName} />
          <LearningPromptBar ref={promptRef} slim placeholder="What do you want to learn?" />
          {home.progress && (
            <>
              <ProgressHero progress={home.progress} hasCohorts={home.activeCohorts.length > 0} />
              {/* A cohort paused a moment ago leaves this section at once. */}
              <CohortJourneys journeys={home.progress.journeys.filter((journey) => activeIds.has(journey.id))} />
            </>
          )}
        </main>
        <aside className={styles.rightRail}>
          <UpcomingEvents variant="light" />
          <ChannelHub />
          <HomeStudyRooms />
        </aside>
        <div className={styles.fullRow}>
          {cohorts.length === 0 && home.recentlyCompleted.length === 0 ? (
            <StartIdeas onPick={(prompt) => promptRef.current?.setPrompt(prompt)} />
          ) : (
            <ActiveCohorts
              items={cohorts}
              finished={home.recentlyCompleted}
              mutationPending={home.mutationPending}
              onPause={home.actions.pauseActiveCohort}
              onResume={home.actions.resumePausedCohort}
              onSave={home.actions.saveLearningSettings}
              onDelete={home.actions.removeSubscribedCohort}
            />
          )}
        </div>
      </div>
    </div>
  );
}
