'use client';

import React from 'react';
import { AlertCircle, ArrowRight, ChevronUp, Clock, Layers, Lock, Play, Sparkles } from 'lucide-react';
import { SeasonShelves, thumbFor, totalMinutes, type ShelfSeason } from './SeasonShelves';
import { cleanSeasonTitle } from '@/src/modules/cohort-builder/shared/cohort-builder/delivery';
import styles from './FeedShape.module.css';

/** Page pacing at a glance: seasons, moments, minutes a day. */
export function PacingChips({ seasons, moments, dailyMinutes }: { seasons: number; moments: number; dailyMinutes: number }) {
  return (
    <ul className={styles.pacing} aria-label="Pacing">
      <li><Layers size={13} aria-hidden="true" /> {seasons} {seasons === 1 ? 'season' : 'seasons'}</li>
      <li><Play size={13} aria-hidden="true" /> {moments} {moments === 1 ? 'moment' : 'moments'}</li>
      <li><Clock size={13} aria-hidden="true" /> ~{dailyMinutes} min/day</li>
    </ul>
  );
}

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
  const lessons = seasons.flatMap(season => season.lessons);
  const moments = lessons.length;
  const checks = [
    { icon: Play, text: `${moments} ${moments === 1 ? 'moment' : 'moments'}` },
    { icon: Clock, text: `${totalMinutes(lessons)} min total` },
    { icon: Layers, text: seasons.length === 1 ? '1 season' : `${seasons.length} seasons, in order` },
    { icon: Lock, text: 'Private for now' },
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
                  <ul className={styles.checks}>
                    {checks.map(({ icon: Icon, text }) => (
                      <li key={text}><Icon size={15} aria-hidden="true" /> {text}</li>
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
