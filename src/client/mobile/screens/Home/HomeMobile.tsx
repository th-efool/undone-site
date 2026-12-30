'use client';

import { useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Play, Presentation, SlidersHorizontal } from 'lucide-react';
import { LearningPromptBar } from '@/src/client/components/global/LearningPromptBar';
import { LoadingScreen } from '@/src/client/components/global/LoadingScreen/LoadingScreen';
import { PullSheet } from '@/src/client/mobile/components/PullSheet/PullSheet';
import { CohortDoor, doorName, doorPath } from '@/src/modules/cohort/shared/door/CohortDoor';
import type { HomeDoor } from '@/src/modules/cohort/shared/manage';
import { ChannelHub } from '@/src/modules/feed-home/client/home/components/ChannelHub/ChannelHub';
import { HowFar } from '@/src/modules/feed-home/client/home/components/HowFar/HowFar';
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

type Sheet = 'week' | 'channel';
const never = () => () => {};
const today = () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

interface HomeMobileProps {
  home: ReturnType<typeof useHome>;
  cohorts: ActiveCohort[];
  door: HomeDoor | null;
  shows: HomePreferences;
  look?: Look;
  userName?: string;
  onCustomise: () => void;
}

/** Home on a phone has the purpose of the page on computers: ask for something new, see how far you came. The other cohorts open when asked for. */
export function HomeMobile({ home, door, cohorts, shows, look, userName, onCustomise }: HomeMobileProps) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const close = () => setSheet(null);
  const greeting = useSyncExternalStore(never, greetingNow, () => 'Hello');
  const date = useSyncExternalStore(never, today, () => '');
  const firstName = userName?.trim().split(/\s+/)[0];
  const active = home.activeCohorts;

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

      {/* Quiet as long as nothing needs them: then the way in is among the buttons below. */}
      {door && door.needs > 0 && <CohortDoor door={door} />}

      <section className={styles.ask} aria-label="Learn something new">
        <p className={styles.headline}>A little <em>curiosity</em> goes a long way.</p>
        <LearningPromptBar slim placeholder="What do you want to learn?" />
      </section>

      {home.progress && shows.showProgressHero && (
        <div className={styles.progress}><ProgressHero progress={home.progress} hasCohorts={active.length > 0} look={look} /></div>
      )}
      {shows.showCohorts && (
        <HowFar
          phone
          items={cohorts}
          finished={home.recentlyCompleted}
          runs={door?.runs}
          pending={home.mutationPending}
          onPause={home.actions.pauseActiveCohort}
          onResume={home.actions.resumePausedCohort}
          onSave={home.actions.saveLearningSettings}
          onRemove={home.actions.removeSubscribedCohort}
        />
      )}
      <WeekStrip onOpen={() => setSheet('week')} />

      <nav className={styles.chips} aria-label="More of Home">
        {door && <Link href={doorPath(door)}><Presentation size={17} aria-hidden="true" />{doorName(door)}</Link>}
        <button type="button" onClick={() => setSheet('channel')}><Play size={15} aria-hidden="true" />Tune feed</button>
        <button type="button" onClick={onCustomise}><SlidersHorizontal size={16} aria-hidden="true" />Customise</button>
      </nav>

      {shows.showStudyRooms && <HomeStudyRooms />}

      {sheet === 'week' && <PullSheet title="Your days" onClose={close}><UpcomingEvents variant="light" /></PullSheet>}
      {sheet === 'channel' && <PullSheet title="Your feed" onClose={close}><ChannelHub /></PullSheet>}
    </main>
  );
}
