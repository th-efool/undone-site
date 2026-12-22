'use client';

import Image from 'next/image';

import type { Cohort } from '@/src/modules/cohort/client/cohort/models';

import { EmptyTab } from './EmptyTab';
import styles from './sections.module.css';

export function HallOfFameMobile({ cohort }: { cohort: Cohort }) {
  const { title, subtitle, categories, legends, userHighlights, recentAchievements } = cohort.hallOfFame;
  const missing = [
    { id: 'highlights', isMissing: userHighlights.length === 0, label: 'Your highlights', hint: 'Complete quests to earn rankings.' },
    { id: 'badges', isMissing: recentAchievements.length === 0, label: 'Achievements', hint: 'Reach milestones to collect badges.' },
    { id: 'legends', isMissing: legends.length === 0, label: 'Hall of Legends', hint: 'Complete every season to join it.' },
  ].filter((entry) => entry.isMissing);

  return (
    <div className={styles.sections}>
      {categories.length === 0 ? (
        <EmptyTab art="mountains" title="Be the first champion">
          No explorers have completed this cohort yet. Finish your quests and claim the first spot.
        </EmptyTab>
      ) : (
        <section>
          <h2>{title}</h2>
          <p className={styles.lead}>{subtitle}</p>
          <ul className={styles.champions}>
            {categories.map((category) => (
              <li key={category.id}>
                <Image src={category.winner.avatarUrl} alt="" width={56} height={56} unoptimized />
                <div>
                  <p className={styles.meta}>{category.title}</p>
                  <h3>{category.winner.name}</h3>
                  <p className={styles.meta}>{category.badge}</p>
                </div>
                <p className={styles.metric}>
                  <strong>{category.primaryMetric}</strong>
                  {category.growthMetric}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {userHighlights.length > 0 && (
        <section>
          <h2>Your highlights</h2>
          <ol className={styles.ranking}>
            {userHighlights.map((item) => (
              <li key={item.id}>
                <b>{item.rank}</b>
                <strong>{item.label}</strong>
                <span>{item.metric}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {legends.length > 0 && (
        <section>
          <h2>Hall of Legends</h2>
          <ol className={styles.ranking}>
            {legends.map((legend) => (
              <li key={legend.id}>
                <b>{legend.rank}</b>
                <Image src={legend.avatarUrl} alt="" width={40} height={40} unoptimized />
                <strong>
                  {legend.name}
                  <small>{legend.achievementTitle}</small>
                </strong>
                <span>{legend.primaryMetric}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {recentAchievements.length > 0 && (
        <section>
          <h2>Recent achievements</h2>
          <ul className={styles.rows}>
            {recentAchievements.map((item) => (
              <li key={item.id}>
                <strong>
                  {item.title}
                  <small>{item.description}</small>
                </strong>
                <span>{item.earnedTime}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {missing.length > 0 && (
        <section>
          <h2>Still to be won</h2>
          <ul className={styles.rows}>
            {missing.map((entry) => (
              <li key={entry.id}>
                <strong>
                  {entry.label}
                  <small>{entry.hint}</small>
                </strong>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
