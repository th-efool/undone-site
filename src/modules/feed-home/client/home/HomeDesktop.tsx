'use client';

import { useCallback, useState } from 'react';
import { ActiveCohorts } from './components/ActiveCohorts/ActiveCohorts';
import { ChannelHub } from './components/ChannelHub/ChannelHub';
import { HomeHero } from './components/HomeHero/HomeHero';
import { RecentlyCompleted } from './components/RecentlyCompleted/RecentlyCompleted';
import { UpcomingEvents } from '@/src/client/components/global/UpcomingEvents';
import { HomeStreakWidget } from './components/HomeStreakWidget';
import { LearningPromptBar } from '@/src/client/components/global/LearningPromptBar';
import { HomeStudyRooms } from './components/HomeStudyRooms';
import { getSubscribedCohorts } from './utils';
import type { UseHomeResult } from './hooks/useHome';
import styles from './Home.module.css';

interface HomeDesktopProps { model: UseHomeResult; userName?: string; }

export function HomeDesktop({ model: home, userName }: HomeDesktopProps) {
  const [isCompletedOpen, setIsCompletedOpen] = useState(false);
  const handlePause = useCallback(
    (cohortId: string, pausedUntil?: Date, reason?: string) => home.actions.pauseActiveCohort(cohortId, pausedUntil, reason),
    [home.actions],
  );
  const handleAddTask = useCallback(() => {
    const input = document.querySelector('textarea, input[placeholder*="learn"]') as HTMLElement;
    input?.focus();
    input?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  const subscribedCohorts = getSubscribedCohorts(home.activeCohorts, home.continueLater);

  return (
    <div className={styles.home} data-desktop>
      <div className={styles.mobileSkeleton} aria-hidden="true" />
      <div className={styles.pageGrid}>
        <main className={styles.leftCol}>
          <HomeHero userName={userName} />
          <LearningPromptBar />
          <ChannelHub />
          <ActiveCohorts
            heading={home.sections.activeCohorts}
            items={subscribedCohorts}
            isLoading={home.loading && subscribedCohorts.length === 0}
            mutationPending={home.mutationPending}
            onPause={handlePause}
            onResume={home.actions.resumePausedCohort}
            onSave={home.actions.saveLearningSettings}
            onDelete={home.actions.removeSubscribedCohort}
          />
          {home.recentlyCompleted.length > 0 && (
            <RecentlyCompleted heading={home.sections.recentlyCompleted} items={home.recentlyCompleted} isOpen={isCompletedOpen} onToggle={() => setIsCompletedOpen((open) => !open)} />
          )}
          <HomeStudyRooms />
        </main>
        <aside className={styles.rightRail}>
          <UpcomingEvents variant="light" showAddTask onAddTask={handleAddTask} />
          <HomeStreakWidget />
        </aside>
      </div>
    </div>
  );
}
