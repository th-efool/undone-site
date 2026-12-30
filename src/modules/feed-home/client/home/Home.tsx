'use client';

import { useState } from 'react';
import { LearningPromptBar } from '@/src/client/components/global/LearningPromptBar';
import { LoadingScreen } from '@/src/client/components/global/LoadingScreen/LoadingScreen';
import { useExperience } from '@/src/client/hooks/useExperience';
import { HomeMobile } from '@/src/client/mobile/screens/Home/HomeMobile';
import { UpcomingEvents } from '@/src/client/components/global/UpcomingEvents';
import { useUserPreferences } from '@/src/shared/preferences/useUserPreferences';
import { ActiveCohorts } from './components/ActiveCohorts/ActiveCohorts';
import { ChannelHub } from './components/ChannelHub/ChannelHub';
import { CohortJourneys } from './components/CohortJourneys/CohortJourneys';
import { HomeCustomiseSheet } from './components/HomeCustomiseSheet/HomeCustomiseSheet';
import { HomeHero } from './components/HomeHero/HomeHero';
import { HomeStudyRooms } from './components/HomeStudyRooms';
import { ProgressHero } from './components/ProgressHero/ProgressHero';
import { pickLook, type SceneId } from './components/ProgressHero/progressLook';
import { useHome } from './hooks/useHome';
import type { ActiveCohort, CompletedCourse, HomeProgress, PausedCohort } from './models';
import { getSubscribedCohorts } from './utils';
import styles from './Home.module.css';

/** Computers get the page below, phones a screen of their own (`HomeMobile`) with the same data and settings. */
export function Home(props: {
  activeCohorts?: ActiveCohort[];
  continueLater?: PausedCohort[];
  recentlyCompleted?: CompletedCourse[];
  progress?: HomeProgress;
  userName?: string;
}) {
  const experience = useExperience();
  const home = useHome(props);
  const { prefs, update } = useUserPreferences();
  const [customiseOpen, setCustomiseOpen] = useState(false);
  const cohorts = getSubscribedCohorts(home.activeCohorts, home.continueLater);
  const activeIds = new Set(home.activeCohorts.map((cohort) => cohort.cohortId || cohort.id));

  const pinnedLook =
    home.progress && prefs.home.sceneStyle !== 'seasonal' && prefs.home.sceneStyle !== 'minimal'
      ? {
          ...pickLook(home.progress, {
            count: home.progress.pieces || home.progress.lessons,
            isLong: home.progress.seconds >= 600,
            boardFull: false,
          }),
          scene: prefs.home.sceneStyle as SceneId,
        }
      : undefined;

  const customise = customiseOpen && (
    <HomeCustomiseSheet
      initial={prefs.home}
      userName={props.userName}
      onSave={(nextHome) => void update({ home: nextHome })}
      onClose={() => setCustomiseOpen(false)}
    />
  );

  if (experience === 'mobile') {
    return (
      <>
        <HomeMobile home={home} cohorts={cohorts} shows={prefs.home} look={pinnedLook} userName={props.userName} onCustomise={() => setCustomiseOpen(true)} />
        {customise}
      </>
    );
  }

  return (
    <div className={styles.home}>
      <LoadingScreen />
      <div className={styles.pageGrid}>
        <main className={styles.leftCol}>
          <HomeHero userName={props.userName} onCustomise={() => setCustomiseOpen(true)} />
          <LearningPromptBar slim placeholder="What do you want to learn?" />
          {home.progress && prefs.home.showProgressHero && (
            <>
              <ProgressHero progress={home.progress} hasCohorts={home.activeCohorts.length > 0} look={pinnedLook} />
              {/* A cohort paused a moment ago leaves this section at once. */}
              {prefs.home.showJourneys && (
                <CohortJourneys journeys={home.progress.journeys.filter((journey) => activeIds.has(journey.id))} />
              )}
            </>
          )}
          {prefs.home.showCohorts && (
            <ActiveCohorts
              items={cohorts}
              finished={home.recentlyCompleted}
              initialTab={prefs.home.defaultTab}
              mutationPending={home.mutationPending}
              onPause={home.actions.pauseActiveCohort}
              onResume={home.actions.resumePausedCohort}
              onSave={home.actions.saveLearningSettings}
              onDelete={home.actions.removeSubscribedCohort}
            />
          )}
        </main>
        <aside className={styles.rightRail}>
          <UpcomingEvents variant="light" />
          <ChannelHub />
          {prefs.home.showStudyRooms && <HomeStudyRooms />}
        </aside>
      </div>
      {customise}
    </div>
  );
}
