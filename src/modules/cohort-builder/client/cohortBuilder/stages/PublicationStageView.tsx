'use client';

import React, { useState } from 'react';
import { Check, Link2, Play, Plus } from 'lucide-react';
import type { CohortWorkspace, CohortAction } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { deriveCohortTitle } from '@/src/modules/cohort-builder/shared/cohort-builder/cohort-metadata';
import { sanitizeHref } from '@/src/modules/cohort-builder/shared/cohort-builder/security';
import { playUrlFor, publicUrlFor } from '../components/ReleasePanel';
import styles from '../CohortBuilder.module.css';

export interface PublicationStageViewProps {
  workspace: CohortWorkspace;
  dispatchAction: (action: CohortAction) => Promise<boolean>;
  onNavigateToDestination?: (url: string) => void;
}

/** Where "Create another" sends the learner: the home prompt where every new cohort starts. */
export const CREATE_ANOTHER_URL = '/quest/start';

export function PublicationStageView({ workspace, onNavigateToDestination }: PublicationStageViewProps) {
  const [shareState, setShareState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const release = workspace.release;
  const receipt = release?.status === 'released' ? release.receipt : undefined;
  const cohortId = receipt?.cohortId ?? release?.cohortId;
  const mode = receipt?.mode ?? release?.mode;
  const releasedAt = receipt?.releasedAt ?? release?.releasedAt;
  const isPublic = mode === 'public_publish';
  const title = deriveCohortTitle(workspace);

  if (!cohortId) {
    return (
      <section className={styles.statePanel} aria-label="Cohort launch" role="status">
        <h2>Finishing your launch…</h2>
        <p>This takes a moment. The page updates on its own when your cohort is live.</p>
      </section>
    );
  }

  const playUrl = playUrlFor(cohortId);
  const shareUrl = publicUrlFor(cohortId);

  const startLearning = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!onNavigateToDestination) return;
    event.preventDefault();
    onNavigateToDestination(playUrl);
  };

  const share = async () => {
    const absolute = new URL(shareUrl, window.location.origin).toString();
    try {
      await navigator.clipboard.writeText(absolute);
      setShareState('copied');
    } catch {
      setShareState('failed');
    }
  };

  return (
    <section className={styles.publication} aria-label="Cohort launch complete">
      <div className={styles.confetti} aria-hidden="true">
        {Array.from({ length: 28 }, (_, i) => (
          <span key={i} style={{ '--c': i } as React.CSSProperties} />
        ))}
      </div>
      <div className={styles.liveStamp} aria-hidden="true">
        <Check size={16} /> Live
      </div>
      <p className={styles.liveNote} aria-hidden="true">¡Vamos! Your feed is live</p>
      <p className={styles.publicationEyebrow}>{isPublic ? 'Published publicly' : 'Ready for you'}</p>
      <h1>{title}</h1>
      <p className={styles.publicationLead}>
        {isPublic
          ? 'Your cohort is live in Explore. Anyone with the link can join.'
          : 'Your cohort is live and only you can see it.'}
        {releasedAt ? ` Launched ${new Date(releasedAt).toLocaleString()}.` : ''}
      </p>
      <div className={styles.publicationActions}>
        <a className={styles.releaseBtn} href={sanitizeHref(playUrl)} onClick={startLearning}>
          <Play size={16} aria-hidden="true" /> Start learning <span className={styles.srOnly}>— start swiping</span>
        </a>
        {isPublic && (
          <button type="button" className={styles.destinationBtn} onClick={() => void share()}>
            <Link2 size={15} aria-hidden="true" /> {shareState === 'copied' ? 'Link copied' : 'Share link'}
          </button>
        )}
        <a className={styles.destinationBtn} href={CREATE_ANOTHER_URL}>
          <Plus size={15} aria-hidden="true" /> Create another
        </a>
      </div>
      <p className={styles.srOnly} role="status" aria-live="polite">
        {shareState === 'copied' ? 'Share link copied to clipboard.' : ''}
      </p>
      {shareState === 'failed' && (
        <p className={styles.disabledReason} role="alert">
          Couldn’t copy automatically. Share this link: <a href={sanitizeHref(shareUrl)}>{shareUrl}</a>
        </p>
      )}
    </section>
  );
}
