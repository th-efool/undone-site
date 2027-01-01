'use client';

import Link from 'next/link';
import React, { useState } from 'react';
import { ArrowUp, Link2, Plus } from 'lucide-react';
import type { CohortWorkspace, CohortAction } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { deriveCohortTitle } from '@/src/modules/cohort-builder/shared/cohort-builder/cohort-metadata';
import { sanitizeHref } from '@/src/modules/cohort-builder/shared/cohort-builder/security';
import { invitePath } from '@/src/modules/cohort/shared/invite';
import { apiUrl } from '@/src/shared/api/apiUrl';
import { playUrlFor, publicUrlFor } from '../components/ReleasePanel';
import styles from '../CohortBuilder.module.css';
import live from './PublicationStageView.module.css';
import { thumbFor } from '../components/SeasonShelves';
import { getCohortSeasonGroups, cleanSeasonTitle } from '@/src/modules/cohort-builder/shared/cohort-builder/delivery';

export interface PublicationStageViewProps {
  workspace: CohortWorkspace;
  dispatchAction: (action: CohortAction) => Promise<boolean>;
  onNavigateToDestination?: (url: string) => void;
}

/** Where "Create another" sends the learner: the home prompt where every new cohort starts. */
export const CREATE_ANOTHER_URL = '/';

/** The launch cheer speaks the language being learned, when there is one. */
const CHEERS: [RegExp, string][] = [
  [/spanish|español|spain/i, '¡Vamos!'],
  [/french|français|france/i, 'Allez !'],
  [/italian|italiano|italy/i, 'Andiamo!'],
  [/german|deutsch/i, 'Los geht’s!'],
  [/japanese|nihongo/i, 'Ikuzo!'],
  [/portuguese|português|brazil/i, 'Vamos lá!'],
];
export function cheerFor(intent: string | undefined): string {
  return CHEERS.find(([pattern]) => pattern.test(intent ?? ''))?.[1] ?? 'Let’s go!';
}

export function PublicationStageView({ workspace, onNavigateToDestination }: PublicationStageViewProps) {
  const [shareState, setShareState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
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
        <p>Updates on its own.</p>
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

  /** A cohort kept to oneself gets a link of its own the first time somebody is invited. */
  const linkToShare = async () => {
    if (isPublic) return shareUrl;
    const response = await fetch(apiUrl(`/api/cohort/${encodeURIComponent(cohortId)}/invite-link`), { method: 'POST', credentials: 'include' });
    const { code, visibility } = await response.json();
    if (visibility === 'PUBLIC') return shareUrl;
    if (!response.ok || !code) throw new Error('No invite link');
    return invitePath(code);
  };

  const share = async () => {
    let absolute: string;
    try {
      absolute = new URL(await linkToShare(), window.location.origin).toString();
      setInviteUrl(absolute);
    } catch {
      setShareState('failed');
      return;
    }
    try {
      await navigator.clipboard.writeText(absolute);
      setShareState('copied');
    } catch {
      setShareState('failed');
    }
  };

  const seasons = getCohortSeasonGroups(workspace);
  const firstMoments = seasons.flatMap(season => season.lessons).slice(0, 3);
  const momentCount = workspace.lessons.length;

  return (
    <section className={live.live} aria-label="Cohort launch complete">
      <span className={live.livePill} aria-hidden="true">Live</span>
      <div className={live.confetti} aria-hidden="true">
        {Array.from({ length: 26 }, (_, i) => (
          <span key={i} style={{ '--c': i } as React.CSSProperties} />
        ))}
      </div>

      <div className={live.stage} aria-hidden="true">
        {[1, 0, 2].map(slot => {
          const moment = firstMoments[slot];
          if (!moment) return null;
          return (
            <figure key={moment.id} className={live.card} data-slot={slot}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbFor(moment.title, `${workspace.intent} ${moment.title}`)} alt="" />
              <span className={live.counter}>{slot + 1} / {Math.min(3, firstMoments.length)}</span>
              {slot === 0 && <figcaption data-title={cleanSeasonTitle(moment.title)} />}
            </figure>
          );
        })}
        <span className={live.stamp}>Live</span>
      </div>

      <aside className={live.summary}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {firstMoments[0] && <img src={thumbFor(title, workspace.intent)} alt="" />}
        <div>
          <h1>{title}</h1>
          <p className={live.bigStat}>
            <strong>{momentCount}</strong>
            <span>{momentCount === 1 ? 'moment' : 'moments'} · {seasons.length} {seasons.length === 1 ? 'season' : 'seasons'}</span>
          </p>
        </div>
        <span className={live.summaryNote} aria-hidden="true">{isPublic ? 'anyone can find it and join' : inviteUrl ? 'only people with your link' : 'just you, for now'}</span>
      </aside>

      <p className={live.headline} aria-hidden="true">
        {cheerFor(workspace.intent)} It’s <em>live</em>.
      </p>
      <p className={styles.srOnly}>
        {isPublic ? 'Your cohort is live in Explore. Anyone with the link can join.' : 'Your cohort is live and only you can see it.'}
        {releasedAt ? ` Launched ${new Date(releasedAt).toLocaleString()}.` : ''}
      </p>

      <div className={live.actions}>
        <div data-dock="">
          <a className={live.primary} href={sanitizeHref(playUrl)} onClick={startLearning} aria-label="Start learning">
            Start swiping <ArrowUp size={17} aria-hidden="true" />
          </a>
        </div>
        <button type="button" className={live.secondary} onClick={() => void share()}>
          <Link2 size={15} aria-hidden="true" /> {shareState === 'copied' ? 'Link copied' : 'Invite friends'}
        </button>
        <Link className={live.tertiary} href={CREATE_ANOTHER_URL}>
          <Plus size={14} aria-hidden="true" /> Create another
        </Link>
      </div>
      <p className={styles.srOnly} role="status" aria-live="polite">
        {shareState === 'copied' ? 'Share link copied to clipboard.' : ''}
      </p>
      {shareState === 'failed' && (
        <p className={styles.disabledReason} role="alert">
          {inviteUrl ? <>Couldn’t copy automatically. Share this link: <a href={sanitizeHref(inviteUrl)}>{inviteUrl}</a></> : 'The invite link didn’t open. Try again.'}
        </p>
      )}
    </section>
  );
}
