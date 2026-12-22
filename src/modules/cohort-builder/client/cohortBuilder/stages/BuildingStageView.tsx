'use client';

import React, { useId } from 'react';
import { AlertCircle, Check, Circle, Loader2, LoaderCircle, Pause, Sparkles } from 'lucide-react';
import type { CohortAction, CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { BUILD_STEP_LABELS } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-view';
import { CREATION_STAGES, type StageStatus } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-progress';
import { isBuildComplete } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-state';
import { deriveChunkTitleAndSummary } from '@/src/modules/cohort-builder/shared/cohort-builder/cohort-metadata';
import { getStageProgressDetails, getValidChunks } from '../stage-selectors';
import { ProcessingFailures, processingFailureMessage } from './ProcessingFailures';
import styles from './BuildingStageView.module.css';
import { thumbFor } from '../components/SeasonShelves';
import { usePhone } from '../mobile/phone';
import { MobileBuilding } from '../mobile/MobileBuilding';

export interface BuildingStageViewProps {
  workspace: CohortWorkspace;
  dispatchAction: (action: CohortAction) => Promise<boolean>;
}

export type BuildState = 'running' | 'complete' | 'failed' | 'stopped' | 'waiting';

export interface KeyIdea {
  topic: string;
  sourceLabels: string[];
}

const FILLER_TOPICS = new Set(['intro', 'introduction', 'outro', 'it begins', 'conclusion', 'summary', 'recap', 'trailer', 'bonus', 'credits', 'the end']);

/** Topics found so far, from understanding results that still match their source version. */
export function collectKeyIdeas(workspace: CohortWorkspace): KeyIdea[] {
  const sources = new Map((workspace.sources ?? []).map(source => [source.id, source]));
  const ideas = new Map<string, KeyIdea>();
  for (const understood of workspace.understanding ?? []) {
    const source = sources.get(understood.sourceId);
    // Skip stale results (source removed or changed) instead of crashing on them.
    if (!source || source.version !== understood.sourceVersion) continue;
    for (const topic of understood.topics) {
      const key = topic.trim().toLocaleLowerCase();
      // Video chapter markers ('HD', 'Intro', 'It Begins') are not ideas worth showing.
      if (!key || (key.match(/\p{L}/gu) ?? []).length < 5 || FILLER_TOPICS.has(key)) continue;
      const existing = ideas.get(key);
      if (existing) {
        if (!existing.sourceLabels.includes(source.label)) existing.sourceLabels.push(source.label);
      } else {
        ideas.set(key, { topic: topic.trim(), sourceLabels: [source.label] });
      }
    }
  }
  return [...ideas.values()];
}

export function deriveBuildState(workspace: CohortWorkspace, details = getStageProgressDetails(workspace)): BuildState {
  if (isBuildComplete(workspace)) return 'complete';
  const stages = CREATION_STAGES.map(stage => details[stage]);
  const hasFailedJob = workspace.processing.jobs?.some(job => job.status === 'failed') ?? false;
  if (hasFailedJob || workspace.processing.status === 'failed' || stages.some(s => s.status === 'failed')) return 'failed';
  if (
    workspace.processing.status === 'queued' ||
    workspace.processing.status === 'processing' ||
    stages.some(s => s.status === 'running')
  ) {
    return 'running';
  }
  if (workspace.processing.error === 'PROCESSING_CANCELED' || stages.some(s => s.status === 'canceled')) return 'stopped';
  return 'waiting';
}

/** Overall progress from 0 to 1; partial credit for the stage in progress. */
export function buildProgressFraction(details: Record<(typeof CREATION_STAGES)[number], StageStatus>): number {
  const total = CREATION_STAGES.reduce((sum, stage) => {
    const item = details[stage];
    if (item.status === 'complete') return sum + 1;
    if (item.totalCount > 0) return sum + Math.min(1, item.completedCount / item.totalCount) * 0.9;
    return sum;
  }, 0);
  return Math.max(0, Math.min(1, total / CREATION_STAGES.length));
}

const STATUS_TEXT: Record<StageStatus['status'], string> = {
  complete: 'Done',
  running: 'Working on it…',
  pending: 'Up next',
  failed: 'Needs attention',
  canceled: 'Stopped',
};

const HEADINGS: Record<BuildState, { title: React.ReactNode; subtitle: string }> = {
  running: {
    title: <>Building your <em>cohort…</em></>,
    subtitle: 'Cutting it into 60–240 s moments. A few minutes.',
  },
  complete: {
    title: <>Your cohort is <em>ready</em></>,
    subtitle: 'Every lesson is drafted. Make it yours.',
  },
  failed: {
    title: <>We hit a <em>snag</em></>,
    subtitle: 'Some of your material needs attention. Everything else is saved.',
  },
  stopped: {
    title: <>Building is <em>paused</em></>,
    subtitle: 'Everything so far is saved.',
  },
  waiting: {
    title: <>Ready to <em>build</em></>,
    subtitle: 'Your sources are saved.',
  },
};

function StepIcon({ status }: { status: StageStatus['status'] }) {
  if (status === 'complete') return <Check size={16} aria-hidden="true" />;
  if (status === 'running') return <LoaderCircle size={16} className={styles.spin} aria-hidden="true" />;
  if (status === 'failed') return <AlertCircle size={16} aria-hidden="true" />;
  if (status === 'canceled') return <Pause size={16} aria-hidden="true" />;
  return <Circle size={16} aria-hidden="true" />;
}

const MAX_PART_TITLES = 6;

/**
 * One "Building your cohort" view for every processing stage
 * (understanding, chunking, analysis, assembly). Learners see a plain
 * checklist, the key ideas found so far, and what they can do next;
 * technical detail stays behind the collapsed "Details" disclosure.
 */
export function BuildingStageView({ workspace, dispatchAction }: BuildingStageViewProps) {
  const headingId = useId();
  const phone = usePhone();
  const sources = workspace.sources ?? [];
  const details = getStageProgressDetails(workspace);
  const state = deriveBuildState(workspace, details);
  const fraction = state === 'complete' ? 1 : buildProgressFraction(details);
  const percent = Math.round(fraction * 100);
  const ideas = collectKeyIdeas(workspace);
  const chunks = getValidChunks(workspace);
  const failedJobs = workspace.processing.jobs?.filter(job => job.status === 'failed') ?? [];
  const workspaceError =
    state === 'failed' && failedJobs.length === 0 && workspace.processing.error
      ? processingFailureMessage(workspace.processing.error)
      : state === 'failed' && failedJobs.length === 0
        ? processingFailureMessage(null)
        : null;
  const hasOrphanedLessons = workspace.lessons.some(lesson => lesson.evidenceStatus === 'orphaned');
  const heading = HEADINGS[state];
  const runningStage = CREATION_STAGES.find(stage => details[stage].status === 'running');
  const display: React.ReactNode =
    state !== 'running'
      ? heading.title
      : runningStage === 'understanding'
        ? <>Reading your <em>material</em></>
        : runningStage === 'chunking'
          ? <>Finding the <em>key ideas</em></>
          : runningStage === 'analysis'
            ? <>Planning your <em>seasons</em></>
            : <>Putting your <em>feed</em> together</>;
  const lessonsDone = workspace.lessons.filter(lesson => lesson.title).length;
  const canOpenReview = state === 'complete' && workspace.journey?.step === 'ready';
  const lessonCount = workspace.lessons.length;
  const readCount = details.understanding.completedCount;

  const sourceStatus = (source: (typeof sources)[number]) => {
    const jobs = workspace.processing.jobs?.filter(job => job.sourceId === source.id) ?? [];
    if (source.state === 'failed' || jobs.some(job => job.status === 'failed')) return "Couldn't finish";
    if (jobs.some(job => job.status === 'canceled')) return 'Stopped';
    if (jobs.length > 0 && jobs.every(job => job.status === 'accepted' || job.status === 'superseded')) return 'Done';
    if (source.state === 'ready' && jobs.length === 0) return state === 'complete' ? 'Done' : 'Read';
    return state === 'running' ? 'Working on it…' : 'Waiting';
  };

  if (phone) {
    return (
      <MobileBuilding
        workspace={workspace}
        dispatchAction={dispatchAction}
        state={state}
        details={details}
        percent={percent}
        ideas={ideas}
        title={display}
        subtitle={state === 'running' ? undefined : heading.subtitle}
        error={workspaceError}
        staleLessons={hasOrphanedLessons}
        statusText={STATUS_TEXT}
        sourceStatus={sourceStatus}
      />
    );
  }

  let footer: React.ReactNode;
  if (canOpenReview) {
    footer = (
      <>
        <p className={styles.footerText}>
          {lessonCount > 0
            ? `${lessonCount} ${lessonCount === 1 ? 'lesson is' : 'lessons are'} ready for you to look over.`
            : 'Your cohort is ready for you to look over.'}
        </p>
        <button type="button" className={styles.primaryBtn} onClick={() => void dispatchAction({ type: 'open_review' })}>
          Review my cohort
        </button>
      </>
    );
  } else if (state === 'complete') {
    footer = <p className={styles.footerText}>All done — your lessons are saved.</p>;
  } else if (state === 'running') {
    footer = (
      <>
        <p className={styles.footerText}>Close the tab if you like — we’ll keep going.</p>
        <div className={styles.footerActions}>
          <button type="button" className={styles.ghostBtn} onClick={() => void dispatchAction({ type: 'open_materials' })}>
            Add or change sources
          </button>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={() => void dispatchAction({ type: 'cancel_text_processing' })}
          >
            Stop building
          </button>
        </div>
      </>
    );
  } else if (state === 'failed') {
    footer = (
      <>
        <p className={styles.footerText}>
          {failedJobs.length > 0
            ? 'Try again or skip the source above to keep going.'
            : 'Try again above, or change your sources.'}
        </p>
        <div className={styles.footerActions}>
          <button type="button" className={styles.ghostBtn} onClick={() => void dispatchAction({ type: 'open_materials' })}>
            Add or change sources
          </button>
        </div>
      </>
    );
  } else {
    footer = (
      <>
        <p className={styles.footerText}>
          {sources.length === 0 ? 'Add a source first, then we can build your cohort.' : 'Nothing is lost — continue when you’re ready.'}
        </p>
        <div className={styles.footerActions}>
          <button type="button" className={styles.ghostBtn} onClick={() => void dispatchAction({ type: 'open_materials' })}>
            Add or change sources
          </button>
          <button
            type="button"
            className={styles.primaryBtn}
            disabled={sources.length === 0}
            onClick={() => void dispatchAction({ type: 'retry_processing' })}
          >
            Continue building
          </button>
        </div>
      </>
    );
  }

  return (
    <section className={styles.view} aria-labelledby={headingId} data-state={state}>
      <div className={styles.book} aria-hidden="true">
        <span className={styles.page3} />
        <span className={styles.page2} />
        <span className={styles.page1} />
        <span className={styles.cover} style={{ backgroundImage: `url(${thumbFor(workspace.title || workspace.intent || 'undone', workspace.intent)})` }}>
          <span className={styles.coverBrand}>UNDONE</span>
          <span className={styles.coverTitle}>{workspace.title && workspace.title !== 'Draft Curriculum' ? workspace.title : workspace.intent}</span>
        </span>
        <span className={styles.coverPill}>
          {lessonCount > 0 ? `${lessonsDone} of ${lessonCount} lessons written` : `${chunks.length} ${chunks.length === 1 ? 'moment' : 'moments'} found`}
        </span>
      </div>
      <div className={styles.body}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>{state === 'running' ? 'Building' : 'Your cohort'}</p>
        <h1 id={headingId} className={styles.srOnly}>{heading.title}</h1>
        <p className={styles.display} aria-hidden="true">{display}</p>
        <p className={styles.subtitle}>{heading.subtitle}</p>
        <div
          className={styles.pipeline}
          role="progressbar"
          aria-label="Overall progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={state === 'complete' ? 'Done' : `${percent}%`}
        >
          {CREATION_STAGES.map(stage => {
            const status = state === 'complete' ? 'complete' : details[stage].status;
            return (
              <span key={stage} className={styles.segment} data-status={status} aria-hidden="true">
                <span className={styles.segmentLabel} data-label={BUILD_STEP_LABELS[stage].short}>
                  {status === 'running' ? <Loader2 size={12} className={styles.spin} /> : <StepIcon status={status} />}
                </span>
              </span>
            );
          })}
        </div>
      </header>

      {state === 'running' && lessonCount === 0 && (
        <ul className={styles.skeleton} aria-hidden="true">
          {[0, 1, 2].map(i => (
            <li key={i} style={{ '--i': i } as React.CSSProperties}>
              <span className={styles.skelThumb} />
              <span className={styles.skelLine} />
              <span className={styles.skelLineShort} />
            </li>
          ))}
        </ul>
      )}

      <div className={styles.columns}>
        <div className={styles.main}>
          <ol className={styles.checklist} aria-label="Steps">
            {CREATION_STAGES.map(stage => {
              const item = details[stage];
              const status = state === 'complete' ? 'complete' : item.status;
              const showCount =
                stage === 'understanding' && status === 'running' && sources.length > 1;
              return (
                <li key={stage} data-status={status} aria-current={status === 'running' ? 'step' : undefined}>
                  <span className={styles.marker}>
                    <StepIcon status={status} />
                  </span>
                  <span className={styles.stepLabel} data-short={BUILD_STEP_LABELS[stage].short}>{BUILD_STEP_LABELS[stage].long}</span>
                  <span className={styles.stepStatus}>
                    {showCount ? `${readCount} of ${sources.length} sources` : STATUS_TEXT[status]}
                  </span>
                </li>
              );
            })}
          </ol>

          <ProcessingFailures workspace={workspace} dispatchAction={dispatchAction} />

          {workspaceError && (
            <div role="alert" className={styles.failure}>
              <p className={styles.failureTitle}>We couldn’t finish building your cohort.</p>
              <p className={styles.failureReason}>{workspaceError}</p>
              <div className={styles.failureActions}>
                <button
                  type="button"
                  className={styles.primaryBtn}
                  disabled={sources.length === 0}
                  onClick={() => void dispatchAction({ type: 'retry_processing' })}
                >
                  Try again
                </button>
              </div>
            </div>
          )}

          {hasOrphanedLessons && (
            <p className={styles.note} role="status">
              A lesson references changed or removed source text. It will be refreshed when building finishes.
            </p>
          )}
        </div>

        <aside className={styles.ideas} aria-label="Key ideas found so far">
          <h2>
            <Sparkles size={14} aria-hidden="true" /> Just found
            {ideas.length > 0 && <span className={styles.count}>{ideas.length}</span>}
          </h2>
          {ideas.length === 0 ? (
            <p className={styles.empty} role="status">
              {state === 'running'
                ? 'Key ideas will appear here as we read your material.'
                : 'No key ideas yet. They appear once your material has been read.'}
            </p>
          ) : (
            <ul className={styles.ideaList} aria-live="polite">
              {[...ideas].reverse().slice(0, 3).map(idea => (
                <li key={idea.topic}>
                  <span className={styles.ideaBadge} aria-hidden="true">{(idea.sourceLabels[0] || '?').trim().charAt(0).toUpperCase()}</span>
                  <span>
                    <small>{idea.sourceLabels[0]}</small>
                    <strong>{idea.topic}</strong>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>

      {sources.length > 0 && (
        <details className={styles.details}>
          <summary>Details</summary>
          <ul className={styles.sourceList}>
            {sources.map(source => {
              const parts = chunks
                .filter(chunk => chunk.sourceId === source.id)
                .sort((a, b) => a.start - b.start);
              return (
                <li key={source.id}>
                  <div className={styles.sourceRow}>
                    <strong>{source.label}</strong>
                    <span>{sourceStatus(source)}</span>
                  </div>
                  {parts.length > 0 && (
                    <>
                      <p className={styles.sourceMeta}>
                        {parts.length} {parts.length === 1 ? 'section' : 'sections'}
                      </p>
                      <ol className={styles.partList}>
                        {parts.slice(0, MAX_PART_TITLES).map((chunk, index) => (
                          <li key={chunk.id}>{deriveChunkTitleAndSummary(chunk, source, index).title}</li>
                        ))}
                        {parts.length > MAX_PART_TITLES && <li>and {parts.length - MAX_PART_TITLES} more</li>}
                      </ol>
                    </>
                  )}
                  {source.provenance?.limitations?.map((limitation, index) => (
                    <p key={index} className={styles.sourceMeta}>
                      {limitation}
                    </p>
                  ))}
                </li>
              );
            })}
          </ul>
        </details>
      )}

      <footer className={styles.footer}>{footer}</footer>
      </div>
    </section>
  );
}
