'use client';

import React from 'react';
import { AlertCircle, ArrowRight, Check, ChevronUp, Sparkles } from 'lucide-react';
import { SeasonShelves, thumbFor, type ShelfSeason } from './SeasonShelves';
import { cleanSeasonTitle } from '@/src/modules/cohort-builder/shared/cohort-builder/delivery';
import styles from './FeedShape.module.css';

/**
 * Review header in the shape of the feed: a phone showing the first moment,
 * the seasons as shelves, and the "Go live" action.
 */
export function FeedShape({
  seasons,
  topic,
  onGoLive,
  blockedReason,
  fixAction,
}: {
  seasons: ShelfSeason[];
  topic: string;
  onGoLive: () => void;
  /** Why the cohort can't launch yet; null when it can. */
  blockedReason: string | null;
  fixAction?: { label: string; run: () => void };
}) {
  const first = seasons[0]?.lessons[0];
  const moments = seasons.reduce((sum, season) => sum + season.lessons.length, 0);
  const checks = [
    `${moments} ${moments === 1 ? 'moment' : 'moments'}, 60–240 s each`,
    seasons.length === 1 ? 'One season, ready to play' : `${seasons.length} seasons, in order`,
    'Private until you choose otherwise',
  ];
  return (
    <section className={styles.feed} aria-label="Your feed preview">
      <p className={styles.display} aria-hidden="true">
        Your <em>feed</em> is taking shape
      </p>
      <p className={styles.tagline} aria-hidden="true">Small moments. Big progress.</p>
      <div className={styles.grid}>
        <div className={styles.phone} aria-hidden="true">
          {first && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbFor(first.title, `${topic} ${first.title}`)} alt="" />
              <span className={styles.progress}><i /><i /><i /></span>
              <span className={styles.caption} data-title={cleanSeasonTitle(first.title)} />
            </>
          )}
          <span className={styles.swipe}>
            <ChevronUp size={18} /> Swipe up for next
          </span>
        </div>
        <div className={styles.side}>
          <SeasonShelves seasons={seasons} topic={topic} />
          <div className={styles.launch} data-blocked={blockedReason ? 'true' : undefined}>
            <div className={styles.launchCopy}>
              {blockedReason ? (
                <>
                  <h3><AlertCircle size={20} aria-hidden="true" /> One thing before launch</h3>
                  <p id="publish-blocked-reason" role="status">
                    {blockedReason}
                    {fixAction && (
                      <>
                        {' '}
                        <button type="button" className={styles.fix} onClick={fixAction.run}>{fixAction.label}</button>
                      </>
                    )}
                  </p>
                </>
              ) : (
                <>
                  <h3><Sparkles size={20} aria-hidden="true" /> Everything checks out</h3>
                  <ul>
                    {checks.map(check => (
                      <li key={check}><Check size={15} aria-hidden="true" /> {check}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <button
              type="button"
              className={styles.goLive}
              onClick={onGoLive}
              disabled={Boolean(blockedReason)}
              aria-describedby={blockedReason ? 'publish-blocked-reason' : undefined}
            >
              Go live <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
