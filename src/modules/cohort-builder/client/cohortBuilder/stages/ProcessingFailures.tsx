'use client';

import type { CohortAction, CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import styles from './BuildingStageView.module.css';

type Job = NonNullable<CohortWorkspace['processing']['jobs']>[number];

/** What went wrong, in plain words, for a failed job or a workspace-level error code. */
export function processingFailureMessage(code: string | null | undefined): string {
  const value = code ?? '';
  if (value === 'PROCESSING_CANCELED') return 'Building was stopped. Everything finished so far is saved.';
  if (value === 'TOO_MANY_CHUNKS') return 'This material is too long to turn into lessons in one go. Try fewer or shorter sources.';
  if (value === 'RATE_LIMITED' || value === 'BUDGET_EXHAUSTED' || value === 'TRANSCRIPT_RATE_LIMIT') {
    return "We're busy right now. Your progress is saved — try again in a few minutes.";
  }
  if (value === 'YOUTUBE_NOT_EMBEDDABLE') return "This video's owner doesn't allow it to be played on other sites.";
  if (value === 'TRANSCRIPT_ACCESS_DENIED' || value === 'TRANSCRIPT_PROVIDER_NOT_AUTHORIZED') {
    return 'This video is private or restricted, so we can’t read it.';
  }
  if (value.startsWith('TRANSCRIPT_')) return "We couldn't get the words spoken in this video.";
  if (value.endsWith('_SIZE_LIMIT') || value === 'SOURCE_LIMIT_EXCEEDED' || value === 'SOURCE_TOO_LARGE') {
    return 'This source is too long to read in one go. Try a shorter one.';
  }
  if (value.startsWith('WEB_')) return "We couldn't open this page. It may be private, offline, or blocking readers.";
  if (value.endsWith('_DEADLINE')) return 'This took too long to read. Trying again usually works.';
  return 'Something went wrong on our side. Your progress is saved — try again.';
}

function failureHeadline(job: Job, label: string | null): string {
  if (!label) return "We couldn't finish putting your lessons together.";
  if (job.stage === 'acquisition' || job.stage === 'extraction' || job.stage === 'understanding') {
    return `We couldn't read “${label}”.`;
  }
  return `We couldn't finish working through “${label}”.`;
}

/**
 * Only actionable failures appear here; normal progress belongs in the checklist.
 * Each failure offers "Try again" when it can be retried and "Skip this source"
 * so one bad source never blocks the whole cohort.
 */
export function ProcessingFailures({
  workspace,
  dispatchAction,
}: {
  workspace: CohortWorkspace;
  dispatchAction: (action: CohortAction) => Promise<boolean>;
}) {
  const failures = workspace.processing.jobs?.filter(job => job.status === 'failed') ?? [];
  if (!failures.length) return null;
  return (
    <section className={styles.failures} aria-label="Problems while building">
      {failures.map(job => {
        const source = job.sourceId ? workspace.sources.find(item => item.id === job.sourceId) : undefined;
        const label = job.sourceId ? source?.label ?? 'one of your sources' : null;
        return (
          <div key={job.id} role="alert" className={styles.failure}>
            <p className={styles.failureTitle}>{failureHeadline(job, label)}</p>
            <p className={styles.failureReason}>
              {job.retryable
                ? processingFailureMessage(job.error)
                : `${processingFailureMessage(job.error)} We tried several times and it still didn't work.`}
            </p>
            <div className={styles.failureActions}>
              {job.retryable ? (
                <button
                  type="button"
                  className={styles.primaryBtn}
                  aria-label={label ? `Try again: ${label}` : 'Try again'}
                  onClick={() => void dispatchAction({ type: 'retry_text_job', jobId: job.id })}
                >
                  Try again
                </button>
              ) : (
                !source && (
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={() => void dispatchAction({ type: 'retry_processing' })}
                  >
                    Start over
                  </button>
                )
              )}
              {source && (
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  aria-label={`Skip this source: ${source.label}`}
                  title="Removes it from this cohort. Your other sources keep building."
                  onClick={() => void dispatchAction({ type: 'remove_source', sourceId: source.id })}
                >
                  Skip this source
                </button>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
