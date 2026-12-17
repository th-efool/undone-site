import { sha256 } from './hash';
import type { CohortWorkspace } from './contracts';

export interface WorkspaceInvariantReport { valid: boolean; violations: string[]; }

/**
 * Canonical source-evidence fingerprint used across deterministic and durable text stages.
 */
export function computeSourceEvidenceFingerprint(
  state: Pick<CohortWorkspace, 'sources'>
): string {
  const sources = state.sources ?? [];
  return sha256(
    JSON.stringify(sources.map(source => [source.id, source.version, source.text]))
  );
}

type BuildInputState = Pick<CohortWorkspace, 'sources' | 'intent' | 'audience' | 'dailyMinutes'>;

function buildInputPayload(state: BuildInputState) {
  const sources = [...(state.sources ?? [])]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map(source => [source.id, source.version, source.input ?? null, source.text, source.locations ?? [], source.provenance ?? null]);
  return {
    sources,
    intent: (state.intent ?? '').trim(),
    audience: (state.audience ?? '').trim(),
    dailyMinutes: state.dailyMinutes ?? 30,
  };
}

/**
 * Build-input fingerprint (v2): sources and pedagogical parameters only.
 * Learner curation (edit, pin, add, reorder lessons) never invalidates an accepted build;
 * `projectAcceptedLessons` already preserves authored lessons on every rebuild.
 */
export function computeBuildInputFingerprint(state: BuildInputState): string {
  return sha256(JSON.stringify({ v: 2, ...buildInputPayload(state) }));
}

/** Pre-v2 formula (included pinned/manual lesson overrides). Read-only: used to upgrade stored records. */
export function computeLegacyBuildInputFingerprint(state: BuildInputState & Pick<CohortWorkspace, 'lessons'>): string {
  const overrides = (state.lessons ?? [])
    .filter(lesson => lesson.manualOverride || lesson.pinned || !lesson.id.startsWith('grounded:'))
    .map(lesson => [lesson.id, lesson.version, lesson.title, lesson.objective, lesson.pinned, lesson.sourceChunkIds]);
  return sha256(JSON.stringify({ ...buildInputPayload(state), overrides }));
}

export type BuildInputMatch = 'current' | 'legacy' | 'absent' | 'mismatch';

/** Compares the stored build-input record against the workspace's current inputs. */
export function matchBuildInput(workspace: CohortWorkspace): BuildInputMatch {
  const stored = workspace.processing?.buildInputFingerprint;
  if (!stored) return 'absent';
  if (stored === computeBuildInputFingerprint(workspace)) return 'current';
  if (stored === computeLegacyBuildInputFingerprint(workspace)) return 'legacy';
  return 'mismatch';
}

/**
 * Single authority for "an accepted build exists for exactly the current inputs".
 * Job rows never decide this: they only describe progress of a build that is not accepted yet.
 */
export function hasAcceptedCurrentBuild(workspace: CohortWorkspace): boolean {
  const processing = workspace.processing;
  if (!processing?.sourceFingerprint) return false;
  if ((workspace.sources ?? []).length === 0 || (workspace.lessons ?? []).length === 0) return false;
  if (processing.sourceFingerprint !== computeSourceEvidenceFingerprint(workspace)) return false;
  const match = matchBuildInput(workspace);
  if (match === 'mismatch') return false;
  // Historical snapshots have no build-input record; only their explicit ready status vouches for them.
  if (match === 'absent') return processing.status === 'ready' && processing.stage === 'done';
  return true;
}

/**
 * A build is complete when an accepted build matches the current inputs and the snapshot says so.
 * `settleBuildLifecycle` keeps status, stage and source states consistent with `hasAcceptedCurrentBuild`.
 */
export function isBuildComplete(workspace: CohortWorkspace): boolean {
  const processing = workspace.processing;
  if (!processing || processing.status !== 'ready' || processing.stage !== 'done') return false;
  if ((workspace.sources ?? []).some(source => (source.state as string) !== 'ready')) return false;
  return hasAcceptedCurrentBuild(workspace);
}

/**
 * Single authoritative check for whether a workspace build is stale or requires a rebuild.
 */
export function isBuildStale(workspace: CohortWorkspace): boolean {
  const sources = workspace.sources ?? [];
  const lessons = workspace.lessons ?? [];
  const processing = workspace.processing;
  if (!processing || sources.length === 0) return false;
  if (processing.status === 'ready' && !isBuildComplete(workspace)) return true;

  const jobs = processing.jobs ?? [];
  const isCanceled =
    processing.error === 'PROCESSING_CANCELED' ||
    jobs.some(j => j.status === 'canceled');
  if (isCanceled) return true;

  if (
    sources.some(
      s => (s.state as string) === 'pending' || s.state === 'stale'
    )
  ) {
    return true;
  }

  const processingStarted = workspace.journey
    ? workspace.journey.processingStarted
    : true;

  if (processing.status === 'idle' && processingStarted) {
    return true;
  }

  if (
    (processing.status === 'queued' || processing.status === 'processing') &&
    lessons.length > 0 &&
    Boolean(processing.sourceFingerprint)
  ) {
    return true;
  }

  if (
    processing.status === 'ready' &&
    (!processing.sourceFingerprint || lessons.length === 0)
  ) {
    return true;
  }

  return false;
}

/**
 * Validates cross-region invariants on a workspace snapshot and reports any contradictions.
 */
export function validateWorkspaceInvariants(
  workspace: CohortWorkspace
): WorkspaceInvariantReport {
  const violations: string[] = [];
  const step = workspace.journey?.step;
  const complete = isBuildComplete(workspace);

  if (step === 'ready' && !complete) {
    violations.push('READY_WITHOUT_COMPLETE_BUILD');
  }
  if (
    step === 'review' &&
    !complete &&
    (workspace.lessons ?? []).length === 0
  ) {
    violations.push('REVIEW_WITHOUT_LESSONS');
  }
  if (step === 'published' && workspace.release?.status !== 'released') {
    violations.push('PUBLISHED_WITHOUT_RELEASE');
  }
  if (step === 'processing' && workspace.journey?.processingStarted === false) {
    violations.push('PROCESSING_STEP_WITHOUT_STARTED_FLAG');
  }
  if (
    workspace.processing?.status === 'ready' &&
    !workspace.processing.sourceFingerprint
  ) {
    violations.push('READY_STATUS_WITHOUT_FINGERPRINT');
  }
  if (
    workspace.processing?.status === 'ready' &&
    workspace.processing.stage !== 'done'
  ) {
    violations.push('READY_STATUS_WITH_NON_DONE_STAGE');
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}

/** Commit-time guard: a snapshot that breaks a cross-region invariant is never persisted. */
export function assertWorkspaceInvariants(workspace: CohortWorkspace): void {
  const report = validateWorkspaceInvariants(workspace);
  if (!report.valid) throw new Error(`WORKSPACE_INVARIANT_VIOLATION:${report.violations.join(',')}`);
}
