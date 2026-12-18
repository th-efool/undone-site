'use client';

import React from 'react';
import { ArrowRight, ChevronUp, Plus, Users } from 'lucide-react';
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
  goLiveDisabled,
}: {
  seasons: ShelfSeason[];
  topic: string;
  onGoLive: () => void;
  goLiveDisabled: boolean;
}) {
  const first = seasons[0]?.lessons[0];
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
        <SeasonShelves seasons={seasons} topic={topic} />
        <span className={styles.noteAdapt} aria-hidden="true">your feed adapts as you learn</span>
        <span className={styles.noteSec} aria-hidden="true">60–240 sec each</span>
      </div>
      <div className={styles.actions}>
        <span className={styles.friends}>
          <Users size={20} aria-hidden="true" /> Learn with friends
          <span className={styles.plus} aria-hidden="true"><Plus size={16} /></span>
          <span className={styles.inviteNote}>invite once you&apos;re live</span>
        </span>
        <button type="button" className={styles.goLive} data-mobile-dashes="true" onClick={onGoLive} disabled={goLiveDisabled}>
          Go live <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
