import Link from 'next/link';
import Image from 'next/image';
import type React from 'react';
import { ArrowRight, BookOpen, Plus, Rocket, Star, Users } from 'lucide-react';
import type { RecommendationResult } from '@/src/modules/cohort-builder/shared/cohort-creation/contracts';
import styles from './RecommendationResults.module.css';
import { RecommendationCover } from './RecommendationCover';

export function RecommendationResults({ result, onCreateOwn }: { result: RecommendationResult; onCreateOwn: () => void }) {
  const hasItems = result.items.length > 0;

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
            Make room for your <em>curiosity</em>
          </h1>
        )}
        <p className={styles.subtitle}>
          {hasItems ? 'Jump into a cohort people are already learning, or build your own.' : 'No matching public cohorts yet. Start a new learning journey.'}
        </p>
        {hasItems && (
          <span className={styles.annotation} aria-hidden="true">
            join one
            <br />
            in a tap
          </span>
        )}
      </header>

      {result.mode === 'database_fallback' && (
        <p role="status" className={styles.status}>
          Showing database search results. AI assistance is unavailable.
        </p>
      )}

      {!hasItems ? (
        <div className={styles.emptyState}>
          <div className={styles.emptyIllustrationWrap}>
            <Image
              src="/images/no-cohort-found-illustration.png"
              alt="Stack of books, glowing lantern, treasure map, and compass"
              className={styles.emptyIllustration}
              width={420}
              height={164}
              priority
            />
          </div>

          <h2 className={styles.emptyTitle}>A new path starts here.</h2>
          <p className={styles.emptySubtitle}>
            No matching public cohorts were found. Be the first to create a cohort for this intent and start learning with a community.
          </p>

          <button
            type="button"
            className={styles.emptyPrimaryCta}
            onClick={onCreateOwn}
            aria-label="Create your own cohort"
          >
            <Plus size={19} strokeWidth={2.2} aria-hidden="true" />
            <span>Create your own cohort</span>
            <ArrowRight size={19} strokeWidth={2.2} aria-hidden="true" />
          </button>

          <div className={styles.emptyFeatures} role="list" aria-label="Cohort creation highlights">
            <div className={styles.emptyFeatureItem} role="listitem">
              <span className={styles.emptyFeatureIcon} aria-hidden="true">
                <Users size={15} strokeWidth={1.9} />
              </span>
              <span>Bring like-minded learners</span>
            </div>
            <div className={styles.emptyFeatureItem} role="listitem">
              <span className={styles.emptyFeatureIcon} aria-hidden="true">
                <BookOpen size={15} strokeWidth={1.9} />
              </span>
              <span>Organize your learning</span>
            </div>
            <div className={styles.emptyFeatureItem} role="listitem">
              <span className={styles.emptyFeatureIcon} aria-hidden="true">
                <Rocket size={15} strokeWidth={1.9} />
              </span>
              <span>Build in public (or keep it private)</span>
            </div>
          </div>
        </div>
      ) : (
        <ul className={styles.tiles} aria-label="Matching cohorts">
          {result.items.map((item, index) => (
            <li className={styles.tile} key={item.cohort.cohortId} style={{ '--i': index } as React.CSSProperties}>
              <RecommendationCover src={item.cohort.coverImage} featured={index === 0} />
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
          <li style={{ '--i': result.items.length } as React.CSSProperties}>
            <button type="button" className={styles.ownTile} onClick={onCreateOwn}>
              <span className={styles.ownPlus} aria-hidden="true">+</span>
              <span className={styles.ownTitle}>Create my own cohort</span>
              <span className={styles.ownNote}>built from your goal</span>
            </button>
          </li>
        </ul>
      )}
    </section>
  );
}
