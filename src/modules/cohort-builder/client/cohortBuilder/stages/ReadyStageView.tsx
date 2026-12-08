'use client';

import { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  Clock,
  FileText,
  Layers,
  Lock,
  Play,
  RotateCcw,
  Sparkles,
  Target,
} from 'lucide-react';
import type {
  CohortAction,
  CohortReleaseReceipt,
  CohortWorkspace,
} from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { deriveReadyStageViewModel } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-view';
import type { EntityRef } from 'interaction-builder/core';
import { playUrlFor, requestCohortRelease } from '../components/ReleasePanel';
import styles from './ReadyStageView.module.css';
import builderStyles from '../CohortBuilder.module.css';

export interface ReadyStageViewProps {
  workspace: CohortWorkspace;
  dispatchAction: (
    action: CohortAction,
    expectedEntities?: EntityRef[]
  ) => Promise<boolean>;
  workspaceId?: string;
  revision?: number;
  /** Navigates the browser (e.g. to /play) after a successful launch. */
  onNavigateToDestination?: (url: string) => void;
  /** Lets the host refresh the canonical snapshot after the server accepted a release. */
  onReleased?: (receipt: CohortReleaseReceipt) => void;
}

const FEATURES = [
  {
    icon: Layers,
    title: 'Learning pieces',
    text: 'Your material has been organized into clear learning units.',
  },
  {
    icon: BookOpen,
    title: 'Source evidence',
    text: 'Relevant passages and references stay attached to each concept.',
  },
  {
    icon: Target,
    title: 'Learning objectives',
    text: 'Each lesson includes a concrete takeaway to focus your study.',
  },
  {
    icon: Lock,
    title: 'Private by default',
    text: 'This cohort is set up for your personal feed until you choose to publish.',
  },
] as const;

const NOTES = [
  {
    icon: FileText,
    title: 'Your material',
    text: 'Everything comes directly from the sources you attached.',
  },
  {
    icon: Clock,
    title: 'Your own pace',
    text: 'Move through lessons whenever you have a focused window.',
  },
  {
    icon: Sparkles,
    title: 'Review first, if you like',
    text: 'Adjust titles and objectives, or publish it publicly, from Review & polish.',
  },
] as const;

export function ReadyStageView({
  workspace,
  dispatchAction,
  workspaceId,
  revision,
  onNavigateToDestination,
  onReleased,
}: ReadyStageViewProps) {
  const [busy, setBusy] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const viewModel = deriveReadyStageViewModel(workspace);
  const releasedCohortId =
    workspace.release?.status === 'released'
      ? (workspace.release.receipt?.cohortId ?? workspace.release.cohortId)
      : undefined;

  const act = async (
    work: () => Promise<unknown>,
    requiresReady = true
  ) => {
    if (busy || (requiresReady && !viewModel.isReady)) return;
    setBusy(true);
    try {
      await work();
    } finally {
      setBusy(false);
    }
  };

  const navigate = (url: string) => {
    if (onNavigateToDestination) onNavigateToDestination(url);
    else window.location.assign(url);
  };

  // Primary path: private release, then straight into /play.
  const handleStartLearning = () =>
    act(async () => {
      setLaunchError(null);
      if (releasedCohortId) {
        navigate(playUrlFor(releasedCohortId));
        return;
      }
      if (!workspaceId) {
        setLaunchError('This cohort is still loading. Try again in a moment.');
        return;
      }
      const outcome = await requestCohortRelease(workspaceId, 'private_activation', revision);
      if (!outcome.ok) {
        setLaunchError(outcome.message);
        return;
      }
      onReleased?.(outcome.receipt);
      navigate(playUrlFor(outcome.receipt.cohortId));
    });

  const handleReview = () =>
    act(() => dispatchAction({ type: 'open_review' }));

  const handleBack = async () => {
    await dispatchAction({ type: 'open_materials' });
  };

  const startDisabledReason = !viewModel.isReady
    ? 'Available when your cohort finishes building.'
    : !viewModel.canActivate && !releasedCohortId
      ? 'Your cohort needs at least one lesson before you can start.'
      : null;

  return (
    <section className={styles.stage} aria-label="Curriculum ready">
      <div className={styles.rays} aria-hidden="true">
        {Array.from({ length: 8 }).map((_, index) => (
          <span key={index} className={styles.ray} />
        ))}
      </div>

      <header className={styles.header}>
        <div className={styles.checkBadge} aria-hidden="true">
          <Check size={28} />
        </div>
        <span className={styles.eyebrow}>{viewModel.eyebrow}</span>
        <h1 className={styles.title}>
          <em>{viewModel.heading}</em>
        </h1>
        <p className={styles.subtitle}>{viewModel.subtitle}</p>
      </header>

      <article className={styles.materialCard} aria-label="Material summary">
        <div className={styles.materialIcon} aria-hidden="true">
          <FileText size={20} />
        </div>
        <div className={styles.materialBody}>
          <h2>{workspace.title || workspace.intent}</h2>
          <p>
            {viewModel.sourceCount}{' '}
            {viewModel.sourceCount === 1 ? 'source' : 'sources'} ·{' '}
            {viewModel.chunkCount}{' '}
            {viewModel.chunkCount === 1 ? 'learning piece' : 'learning pieces'} ·{' '}
            {viewModel.lessonCount}{' '}
            {viewModel.lessonCount === 1 ? 'lesson' : 'lessons'}
          </p>
        </div>
        <span className={styles.processedBadge}>
          <Check size={13} aria-hidden="true" />
          {viewModel.badgeLabel}
        </span>
      </article>

      <section
        className={styles.section}
        aria-labelledby="ready-included-heading"
      >
        <span id="ready-included-heading" className={styles.sectionLabel}>
          What's included
        </span>
        <div className={styles.featureGrid}>
          {FEATURES.map(feature => {
            const Icon = feature.icon;
            return (
              <article key={feature.title} className={styles.featureCard}>
                <div className={styles.featureIcon} aria-hidden="true">
                  <Icon size={18} />
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
              </article>
            );
          })}
        </div>
      </section>

      <div className={styles.notesRow} aria-label="Experience notes">
        {NOTES.map(note => {
          const Icon = note.icon;
          return (
            <div key={note.title} className={styles.noteItem}>
              <Icon size={16} aria-hidden="true" />
              <div>
                <strong>{note.title}</strong>
                <span>{note.text}</span>
              </div>
            </div>
          );
        })}
      </div>

      {launchError && (
        <div className={builderStyles.inlineError} role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <p>{launchError}</p>
          <button type="button" onClick={handleStartLearning} disabled={busy}>
            <RotateCcw size={14} aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      <footer className={styles.actions}>
        <button
          type="button"
          className={styles.primaryAction}
          disabled={Boolean(startDisabledReason) || busy}
          aria-describedby={startDisabledReason ? 'ready-start-reason' : undefined}
          onClick={handleStartLearning}
        >
          {busy ? 'Starting…' : 'Start learning'}
          <Play size={17} aria-hidden="true" />
        </button>
        {startDisabledReason && (
          <p id="ready-start-reason" className={builderStyles.disabledReason}>
            {startDisabledReason}
          </p>
        )}
        <div className={styles.secondaryActions}>
          <button
            type="button"
            className={styles.secondaryAction}
            disabled={!viewModel.canReview || busy}
            onClick={handleReview}
          >
            Review &amp; polish
          </button>
          <button
            type="button"
            className={styles.ghostAction}
            disabled={!viewModel.canReturnToMaterial || busy}
            onClick={() => act(handleBack, false)}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            Back to material
          </button>
        </div>
      </footer>
    </section>
  );
}
