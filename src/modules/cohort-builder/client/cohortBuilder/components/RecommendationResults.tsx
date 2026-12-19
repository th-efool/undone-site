import Link from 'next/link';
import type React from 'react';
import { ArrowRight, Star, Users } from 'lucide-react';
import type { RecommendationResult } from '@/src/modules/cohort-builder/shared/cohort-creation/contracts';
import styles from './RecommendationResults.module.css';
import { useState } from 'react';
import { RecommendationCover } from './RecommendationCover';
import { FoundSources, type FoundSource } from './FoundSources';

export function RecommendationResults({
  result,
  onCreateOwn,
  onBuildFrom,
}: {
  result: RecommendationResult;
  onCreateOwn: () => void;
  onBuildFrom?: (items: FoundSource[]) => Promise<boolean>;
}) {
  const hasItems = result.items.length > 0;
  const [foundCount, setFoundCount] = useState(0);
  const shown = result.items.slice(0, 3);

  return (
    <section aria-label="Cohort recommendations" className={styles.results}>
      <header className={styles.heading}>
        <p className={styles.eyebrow}>{result.intent.topic.value}</p>
        {hasItems ? (
          <h1>
            We found your <em>way in</em>
          </h1>
        ) : (
          <h1>
            Let&apos;s build your <em>way in</em>
          </h1>
        )}
        <p className={styles.subtitle}>
          {hasItems ? 'Jump into a cohort people are already learning, or build your own.' : 'Nobody has started this one yet. We found sources to build it from.'}
        </p>
      </header>

      {result.mode === 'database_fallback' && (
        <p role="status" className={styles.status}>
          Showing database search results. AI assistance is unavailable.
        </p>
      )}

      <ul className={styles.tiles} data-empty={hasItems ? undefined : 'true'} aria-label={hasItems ? 'Matching cohorts' : 'Start your cohort'}>
          {shown.map((item, index) => (
            <li className={styles.tile} key={item.cohort.cohortId} style={{ '--i': index } as React.CSSProperties}>
              <RecommendationCover src={item.cohort.coverImage} featured={index === 0} title={item.cohort.title} />
              <Link
                className={styles.tileLink}
                href={`/cohort/${encodeURIComponent(item.cohort.cohortId)}`}
                aria-label={`Join ${item.cohort.title}`}
              >
                <span>
                  {item.isBestMatch && (
                    <span className={styles.tileBadge}>
                      <Star size={12} fill="currentColor" aria-hidden="true" />
                      {result.mode === 'ai' ? 'Best match' : 'First search result'}
                    </span>
                  )}
                  <h2 className={styles.tileTitle}>{item.cohort.title}</h2>
                  {(item.cohort.description || item.reason) && <span className={styles.tileDesc}>{item.cohort.description || item.reason}</span>}
                </span>
                <span className={styles.tileMeta}>
                  <span>
                    <Users size={14} aria-hidden="true" /> {item.cohort.memberCount.toLocaleString('en-US')} learning
                  </span>
                  <small>
                    {item.cohort.lessonCount} lessons
                    {item.cohort.estimatedCompletionTime ? ` · ${item.cohort.estimatedCompletionTime}` : ''}
                  </small>
                  <span className={styles.tileJoin}>
                    Join <ArrowRight size={14} aria-hidden="true" />
                  </span>
                </span>
              </Link>
              {item.cohort.description && <p className={styles.srOnly}>{item.reason}</p>}
            </li>
          ))}
          <li style={{ '--i': shown.length } as React.CSSProperties}>
            <button type="button" className={styles.ownTile} onClick={onCreateOwn} aria-label={hasItems ? 'Create my own cohort' : 'Create your own cohort'}>
              <span className={styles.ownPlus} aria-hidden="true">+</span>
              <span className={styles.ownTitle}>
                Build mine
                <br />
                {foundCount > 0 ? <>from <em>{foundCount} {foundCount === 1 ? 'source' : 'sources'}</em></> : <em>from your goal</em>}
              </span>
            </button>
          </li>
      </ul>
      {onBuildFrom && (
        <FoundSources topic={result.intent.topic.value} onBuild={onBuildFrom} onFound={setFoundCount} joinable={shown.length} />
      )}
    </section>
  );
}
