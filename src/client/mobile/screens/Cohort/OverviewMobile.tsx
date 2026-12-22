'use client';

import { useState } from 'react';
import Image from 'next/image';
import { Check } from 'lucide-react';

import type { Cohort } from '@/src/modules/cohort/client/cohort/models';

import { CommunityLink } from './CommunityLink';
import { titleCase } from './format';
import styles from './sections.module.css';

const LONG_TEXT = 320;

/** Cohorts store a language code ("en") or a plain name. */
function languageName(value: string) {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(value) ?? value;
  } catch {
    return value;
  }
}

export function OverviewMobile({ cohort }: { cohort: Cohort }) {
  const { overview, creator } = cohort;
  const [isExpanded, setIsExpanded] = useState(false);
  const isLong = overview.description.length > LONG_TEXT;
  // Quests and seasons are the headline numbers; everything else reads better as text rows.
  const [quests, seasons, ...details] = overview.expeditionStats;
  const stats = [
    quests,
    seasons,
    { id: 'learners', label: 'Learners', value: cohort.stats.explorerCount.toLocaleString() },
  ].filter(Boolean);
  const facts = [
    { id: 'level', label: 'Level', value: titleCase(cohort.difficulty) },
    ...details.map((stat) => (stat.label === 'Language' ? { ...stat, value: languageName(stat.value) } : stat)),
    { id: 'goal', label: 'Daily goal', value: cohort.progress.dailyGoal },
    { id: 'topics', label: 'Topics', value: cohort.categories.map((category) => category.label).join(', ') },
    ...overview.journeySummary,
    ...overview.expeditionProgress,
  ].filter((fact, index, all) => fact.value && all.findIndex((other) => other.value === fact.value) === index);

  return (
    <div className={styles.sections}>
      <section>
        <h2>About this cohort</h2>
        <p className={isLong && !isExpanded ? styles.clamped : styles.prose}>{overview.description}</p>
        {isLong && (
          <button type="button" className={styles.textButton} aria-expanded={isExpanded} onClick={() => setIsExpanded(!isExpanded)}>
            {isExpanded ? 'Show less' : 'Read more'}
          </button>
        )}
      </section>

      <section>
        <h2>What you&apos;ll learn</h2>
        <ul className={styles.checklist}>
          {overview.learningObjectives.map((objective) => (
            <li key={objective.id}>
              <span>
                <Check size={14} strokeWidth={2.5} aria-hidden="true" />
              </span>
              {objective.text}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Expedition stats</h2>
        <dl className={styles.stats}>
          {stats.map((stat) => (
            <div key={stat.id}>
              <dt>{stat.label}</dt>
              <dd>{stat.value}</dd>
            </div>
          ))}
        </dl>
        <dl className={styles.facts}>
          {facts.map((fact) => (
            <div key={fact.id}>
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <h2>How it works</h2>
        <ul className={styles.pillars}>
          {overview.pillars.map((pillar) => (
            <li key={pillar.id}>
              <strong>{pillar.title}</strong>
              {pillar.description}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Your guide</h2>
        <div className={styles.person}>
          <Image src={creator.avatarUrl || '/mock/avatars/a.webp'} alt="" width={52} height={52} unoptimized />
          <div>
            <strong>{creator.name}</strong>
            <p>{titleCase(creator.role)}</p>
          </div>
        </div>
        <p className={styles.prose}>{creator.bio}</p>
        <CommunityLink cohortId={cohort.id}>Open the community</CommunityLink>
      </section>
    </div>
  );
}
