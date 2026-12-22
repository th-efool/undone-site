'use client';

import React from 'react';
import { ArrowRight, Clock, Layers, PlayCircle } from 'lucide-react';
import type { CohortAction, CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { isBuildComplete } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-state';
import { getCohortSeasonGroups } from '@/src/modules/cohort-builder/shared/cohort-builder/delivery';
import { thumbFor } from '../components/SeasonShelves';
import styles from './ReadyStage.module.css';

export interface ReadyStageViewProps {
  workspace: CohortWorkspace;
  dispatchAction: (action: CohortAction) => Promise<boolean>;
  /** Opens the Ask Undone sheet. */
  onAskUndone?: () => void;
}

/** The build is done: the seasons laid out as cards, the numbers, and the way into the feed. */
export function ReadyStageView({ workspace, dispatchAction, onAskUndone }: ReadyStageViewProps) {
  const ready = isBuildComplete(workspace);
  const seasons = getCohortSeasonGroups(workspace);
  const titleOf = (season: (typeof seasons)[number]) => workspace.presentation?.seasonTitles?.[season.key] ?? season.title;
  const shown = seasons.slice(0, 4);
  const sourceCount = workspace.sources?.length ?? 0;
  const momentCount = workspace.lessons.length;
  // Moments run 60–240 s; the midpoint gives an honest rough total.
  const minutes = Math.max(1, Math.round((momentCount * 150) / 60));

  return (
    <section className={styles.ready} aria-label="Your cohort is ready">
      <p className={styles.eyebrow}>{workspace.intent}</p>
      <h1 className={styles.headline}>
        Your cohort is <em>ready</em>
      </h1>

      <div className={styles.deck}>
      <ol className={styles.cards} aria-label="Seasons" data-scroll-x="">
        {shown.map((season, index) => (
          <li key={season.key} className={styles.card} style={{ '--i': index, '--n': shown.length } as React.CSSProperties}>
            <span className={styles.cardLabel}>Season {index + 1}</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbFor(titleOf(season), `${workspace.intent} ${titleOf(season)}`)} alt="" />
            <strong>{titleOf(season)}</strong>
            <small>
              {season.lessons.length} {season.lessons.length === 1 ? 'moment' : 'moments'}
            </small>
          </li>
        ))}
      </ol>
      {sourceCount > 0 && (
        <span className={styles.note} aria-hidden="true">
          built from your {sourceCount} {sourceCount === 1 ? 'source' : 'sources'}
        </span>
      )}
      </div>

      <dl className={styles.stats}>
        <div><dt>{seasons.length === 1 ? 'Season' : 'Seasons'}</dt><dd>{seasons.length}</dd><Layers className={styles.statIcon} size={20} aria-hidden="true" /></div>
        <div><dt>{momentCount === 1 ? 'Moment' : 'Moments'}</dt><dd>{momentCount}</dd><PlayCircle className={styles.statIcon} size={20} aria-hidden="true" /></div>
        <div><dt>Minutes</dt><dd>~{minutes}</dd><Clock className={styles.statIcon} size={20} aria-hidden="true" /></div>
      </dl>
      <p className={styles.caption}>Bite-sized: every moment is 60–240 s.</p>

      <div className={styles.actions}>
        <div data-dock="">
          <button type="button" className={styles.primary} disabled={!ready} onClick={() => void dispatchAction({ type: 'open_review' })}>
            See your feed <ArrowRight size={17} aria-hidden="true" />
          </button>
        </div>
        {onAskUndone && (
          <button type="button" className={styles.secondary} onClick={onAskUndone}>
            Ask Undone to tweak it
          </button>
        )}
      </div>
    </section>
  );
}
