'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Rocket, Globe, Play, Loader2, RotateCcw } from 'lucide-react';
import type { CohortWorkspace, CohortReleaseReceipt } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { validateCohortReadiness } from '@/src/modules/cohort-builder/shared/cohort-builder/readiness';
import { sanitizeHref } from '@/src/modules/cohort-builder/shared/cohort-builder/security';
import styles from '../CohortBuilder.module.css';

export type ReleaseMode = 'private_activation' | 'public_publish';
/** Said before a cohort with the creator's own material goes public. */
export const OWN_TEXT_WARNING = 'The text of your PDFs and notes will be open to everybody.';
export const hasOwnText = (workspace: CohortWorkspace) => workspace.sources.some(({ input }) => !input || input.kind === 'pdf');

export type ReleaseOutcome =
  | { ok: true; receipt: CohortReleaseReceipt }
  | { ok: false; message: string };

/** Where a learner starts playing a released cohort. */
export function playUrlFor(cohortId: string): string {
  return `/play?cohort=${encodeURIComponent(cohortId)}`;
}

/** Public overview page of a publicly published cohort. */
export function publicUrlFor(cohortId: string): string {
  return `/cohort/${encodeURIComponent(cohortId)}`;
}

function friendlyReleaseError(status: number, data: { code?: string; report?: { blockers?: string[] } } | null): string {
  const code = data?.code;
  if (code === 'COHORT_NOT_READY' || data?.report?.blockers?.length) {
    const blockers = data?.report?.blockers ?? [];
    return blockers.length
      ? `This cohort isn't ready yet: ${blockers.join(' ')}`
      : "This cohort isn't ready yet. Check the lessons, then try again.";
  }
  if (code === 'STALE_WORKSPACE') return 'Your cohort changed a moment ago. Try again to launch the latest version.';
  if (code === 'CANNOT_DOWNGRADE_PUBLIC_COHORT') return "This cohort is already public, so it can't be made private again.";
  if (code === 'COHORT_ARCHIVED') return 'This cohort is in the archive. Bring it back under Cohorts you run, then try again.';
  if (code === 'RESTRICTED_LESSONS') return 'Some of its lessons come from private sources. Hide them under Cohorts you run, then try again.';
  if (code === 'WORKSPACE_ARCHIVED') return "This cohort was archived, so it can't be launched.";
  if (status === 401 || status === 403) return 'Your session ended. Sign in again, then try again.';
  return 'Something went wrong while launching. Your cohort is safe. Please try again.';
}

/** Single release path for the builder UI: the server owns the commit; callers refresh the snapshot afterwards. */
export async function requestCohortRelease(
  workspaceId: string,
  mode: ReleaseMode,
  expectedRevision?: number
): Promise<ReleaseOutcome> {
  let response: Response;
  try {
    response = await fetch(`/api/cohort-builder/workspaces/${workspaceId}/release`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode,
        expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
      }),
    });
  } catch {
    return { ok: false, message: "We couldn't reach the server. Check your connection and try again." };
  }
  let data: { code?: string; receipt?: CohortReleaseReceipt; report?: { blockers?: string[] } } | null = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok || !data?.receipt) {
    console.warn('[cohort-release] release failed', { status: response.status, code: data?.code });
    return { ok: false, message: friendlyReleaseError(response.status, data) };
  }
  return { ok: true, receipt: data.receipt };
}

export interface ReleasePanelProps {
  workspace: CohortWorkspace;
  workspaceId: string;
  revision?: number;
  onNavigateToDestination?: (url: string) => void;
  /** Called after the server accepted the release, so the host can refresh the canonical snapshot. */
  onReleased?: (receipt: CohortReleaseReceipt) => void;
  /** Private is the default; public is an explicit opt-in. */
  initialMode?: ReleaseMode;
}

export function ReleasePanel({
  workspace,
  workspaceId,
  revision,
  onNavigateToDestination,
  onReleased,
  initialMode,
}: ReleasePanelProps) {
  const released = workspace.release?.status === 'released';
  const isPubliclyPublished = released && workspace.release?.mode === 'public_publish';

  const [selectedMode, setSelectedMode] = useState<ReleaseMode>(
    isPubliclyPublished ? 'public_publish' : (initialMode ?? 'private_activation')
  );
  const [isReleasing, setIsReleasing] = useState(false);
  const [releaseError, setReleaseError] = useState<string | null>(null);
  const [localReceipt, setLocalReceipt] = useState<CohortReleaseReceipt | null>(null);

  const readiness = useMemo(() => validateCohortReadiness(workspace, selectedMode), [workspace, selectedMode]);

  const snapshotReceipt = released ? (workspace.release?.receipt ?? null) : null;
  const receipt = localReceipt && (!snapshotReceipt || localReceipt.releasedAt >= snapshotReceipt.releasedAt)
    ? localReceipt
    : snapshotReceipt;
  const cohortId = receipt?.cohortId ?? (released ? workspace.release?.cohortId : undefined);
  const liveMode: ReleaseMode | undefined = receipt?.mode ?? (released ? workspace.release?.mode : undefined);
  const isLive = Boolean(cohortId);
  const isPublic = liveMode === 'public_publish';
  // A live private cohort can still be upgraded to public; a live public one needs no further release.
  const canRelease = !isLive || (!isPublic && selectedMode === 'public_publish');

  const handleRelease = async () => {
    if (!readiness.ready || isReleasing) return;
    setIsReleasing(true);
    setReleaseError(null);
    const expectedRevision = revision ?? (workspace as { revision?: number }).revision;
    const outcome = await requestCohortRelease(workspaceId, selectedMode, expectedRevision);
    setIsReleasing(false);
    if (!outcome.ok) {
      setReleaseError(outcome.message);
      return;
    }
    setLocalReceipt(outcome.receipt);
    onReleased?.(outcome.receipt);
    if (outcome.receipt.mode === 'private_activation') {
      onNavigateToDestination?.(playUrlFor(outcome.receipt.cohortId));
    }
  };

  const releaseLabel = selectedMode === 'public_publish' ? 'Publish publicly' : 'Start learning';

  return (
    <section id="builder-release" className={styles.releaseSection} aria-label="Launch your cohort">
      <div className={styles.releaseHeader}>
        <div className={styles.releaseTitleGroup}>
          <Rocket size={20} className={styles.releaseIcon} aria-hidden="true" />
          <h3>Launch your cohort</h3>
        </div>
        {isLive ? (
          <span className={styles.badgeReleased} role="status">
            <CheckCircle2 size={13} aria-hidden="true" />
            {isPublic ? 'Live and public' : 'Live (only you)'}
          </span>
        ) : readiness.ready ? (
          <span className={styles.badgeReady} role="status">
            <CheckCircle2 size={13} aria-hidden="true" />
            Ready to launch
          </span>
        ) : (
          <span className={styles.badgeBlocked} role="status">
            <AlertCircle size={13} aria-hidden="true" />
            {readiness.blockers.length} thing{readiness.blockers.length === 1 ? '' : 's'} to fix
          </span>
        )}
      </div>

      {!isPublic && (
        <label className={styles.publicOptIn}>
          <input
            type="checkbox"
            checked={selectedMode === 'public_publish'}
            onChange={event => {
              setSelectedMode(event.target.checked ? 'public_publish' : 'private_activation');
              setReleaseError(null);
            }}
          />
          <span>
            <strong>
              <Globe size={14} aria-hidden="true" /> Also publish publicly
            </strong>
            <span>
              {isLive
                ? 'List it in Explore so anyone can find and join it. The people in it are told, and new people can’t read what was written in the chat before they came.'
                : 'Off: only you can see it. On: it is listed in Explore so anyone can join.'}{' '}
              {hasOwnText(workspace) && `${OWN_TEXT_WARNING} `}Public cohorts can’t be made private again.
            </span>
          </span>
        </label>
      )}

      {readiness.blockers.length > 0 && (
        <div className={styles.blockersContainer} role="alert" aria-live="polite">
          <h4 className={styles.blockersTitle}>
            <AlertCircle size={15} aria-hidden="true" />
            Before you can launch
          </h4>
          <ul className={styles.blockersList}>
            {readiness.blockers.map((blocker, index) => (
              <li key={index}>{blocker}</li>
            ))}
          </ul>
        </div>
      )}

      {readiness.warnings.length > 0 && (
        <div className={styles.warningsContainer} role="status">
          <h4 className={styles.warningsTitle}>
            <AlertTriangle size={15} aria-hidden="true" />
            Worth a look
          </h4>
          <ul className={styles.warningsList}>
            {readiness.warnings.map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {releaseError && (
        <div className={styles.inlineError} role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <p>{releaseError}</p>
          <button type="button" onClick={() => void handleRelease()} disabled={isReleasing || !readiness.ready}>
            <RotateCcw size={14} aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      {receipt && (
        <p className={styles.releaseSubnote} role="status">
          Launched {new Date(receipt.releasedAt).toLocaleString()} as a {isPublic ? 'public' : 'private'} cohort.
        </p>
      )}

      <div className={styles.releaseActionsBar}>
        <div className={styles.releaseLinks}>
          {cohortId && (
            <a href={sanitizeHref(playUrlFor(cohortId))} className={styles.destinationBtn}>
              <Play size={14} aria-hidden="true" /> Start learning
            </a>
          )}
          {cohortId && isPublic && (
            <a href={sanitizeHref(publicUrlFor(cohortId))} className={styles.destinationBtn}>
              View public page
            </a>
          )}
        </div>

        {canRelease && (
          <button
            type="button"
            className={styles.releaseBtn}
            disabled={!readiness.ready || isReleasing}
            onClick={() => void handleRelease()}
          >
            {isReleasing ? (
              <>
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                {selectedMode === 'public_publish' ? 'Publishing…' : 'Starting…'}
              </>
            ) : (
              <>
                {releaseLabel}
                {selectedMode === 'public_publish' ? <Globe size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
              </>
            )}
          </button>
        )}
      </div>
    </section>
  );
}
