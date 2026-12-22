'use client';

import { useRef, useState, type CSSProperties } from 'react';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';
import {
  LearningPromptBar,
  type LearningPromptBarHandle,
} from '@/src/client/components/global/LearningPromptBar';
import { HIGH_VALUE_TEMPLATES } from '@/src/client/components/global/LearningPromptBar/LearningPromptBar';
import { SubscribedCohortCard } from '@/src/modules/feed-home/client/home/components/ActiveCohorts/SubscribedCohortCard';
import { ChannelHub } from '@/src/modules/feed-home/client/home/components/ChannelHub/ChannelHub';
import { RecentlyCompleted } from '@/src/modules/feed-home/client/home/components/RecentlyCompleted/RecentlyCompleted';
import { getSubscribedCohorts } from '@/src/modules/feed-home/client/home/utils';
import type { UseHomeResult } from '@/src/modules/feed-home/client/home/hooks/useHome';
import { HomeHero } from './components/HomeHero';
import { ComingUp, StudyRoomsEntry } from './components/HomeExtras';

import styles from './HomeMobile.module.css';

interface HomeMobileProps {
  model: UseHomeResult;
  userName?: string;
}

const IDEA_COVERS: Record<string, string> = {
  guitar: 'guitar-vinyl',
  cooking: 'bread-dough',
  'teach-class': 'chalkboard-math',
  'exam-prep': 'books-lamp',
  language: 'cafe-conversation',
  'web-dev': 'laptop-desk',
  'ai-basics': 'brain-garden',
};

export function HomeMobile({ model: home, userName }: HomeMobileProps) {
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [isCompletedOpen, setIsCompletedOpen] = useState(false);
  const promptRef = useRef<LearningPromptBarHandle>(null);

  const cohorts = getSubscribedCohorts(home.activeCohorts, home.continueLater);
  const canExpand = cohorts.length > 2;
  const isExpanded = canExpand && showAll;
  const needle = isExpanded ? query.trim().toLowerCase() : '';
  const visibleCohorts = cohorts.filter(
    ({ title, provider }) => title.toLowerCase().includes(needle) || provider.toLowerCase().includes(needle),
  );

  return (
    <main className={styles.mobileHome}>
      <HomeHero
        cohort={cohorts[0]}
        isPaused={home.activeCohorts.length === 0}
        userName={userName}
        pending={home.mutationPending}
        onResume={home.actions.resumePausedCohort}
      />

      <section aria-label="Create a cohort" className={styles.prompt}>
        <LearningPromptBar ref={promptRef} />
      </section>

      <div className={styles.sections}>
        <ChannelHub compact />

        {cohorts.length > 0 ? (
          <section aria-labelledby="your-cohorts">
            <div className={styles.sectionHeader}>
              <h2 id="your-cohorts">Your cohorts</h2>
              {canExpand && (
                <button type="button" aria-expanded={isExpanded} onClick={() => setShowAll((open) => !open)}>
                  {isExpanded ? 'Show less' : <>See all <ArrowRight size={16} aria-hidden="true" /></>}
                </button>
              )}
            </div>
            {home.mutationPending && <span role="status" className="sr-only">Saving changes</span>}
            {isExpanded && (
              <input
                type="search"
                className={styles.search}
                aria-label="Search cohorts"
                placeholder="Search your cohorts"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            )}
            {visibleCohorts.length === 0 && <p className={styles.noMatches}>No matching cohorts found.</p>}
            <div
              className={isExpanded ? styles.grid : styles.rail}
              style={cohorts.length === 1 ? ({ '--cover-ratio': '2 / 1' } as CSSProperties) : undefined}
            >
              {visibleCohorts.map((cohort) => {
                const id = cohort.cohortId || cohort.id;
                return (
                  <SubscribedCohortCard
                    key={id}
                    cohort={cohort}
                    disabled={home.mutationPending}
                    onPause={(until) => home.actions.pauseActiveCohort(id, until)}
                    onResume={() => home.actions.resumePausedCohort(id)}
                    onSave={(settings) => home.actions.saveLearningSettings(id, settings)}
                    onDelete={() => home.actions.removeSubscribedCohort(id)}
                  />
                );
              })}
            </div>
          </section>
        ) : (
          <section aria-labelledby="ideas">
            <div className={styles.sectionHeader}>
              <h2 id="ideas">Start with an idea</h2>
            </div>
            <div className={styles.rail}>
              {HIGH_VALUE_TEMPLATES.map((idea) => (
                <button
                  key={idea.id}
                  type="button"
                  className={styles.idea}
                  onClick={() => promptRef.current?.setPrompt(idea.prompt)}
                >
                  <span className={styles.ideaCover}>
                    <Image src={`/images/creation/thumbs/${IDEA_COVERS[idea.id]}.webp`} alt="" width={160} height={200} />
                  </span>
                  <span className={styles.ideaTitle}>{idea.title}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        <ComingUp />
        <StudyRoomsEntry />

        {home.recentlyCompleted.length > 0 && (
          <RecentlyCompleted
            heading={home.sections.recentlyCompleted}
            items={home.recentlyCompleted}
            isOpen={isCompletedOpen}
            onToggle={() => setIsCompletedOpen((open) => !open)}
          />
        )}
      </div>
    </main>
  );
}
