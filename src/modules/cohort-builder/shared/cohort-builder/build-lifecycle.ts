import type { CohortWorkspace } from './contracts';
import {
  computeBuildInputFingerprint,
  hasAcceptedCurrentBuild,
  isBuildComplete,
  matchBuildInput,
} from './creation-state';

export type TextJobView = NonNullable<CohortWorkspace['processing']['jobs']>[number];

/** Pipeline order; the first stage with unaccepted work is the one the learner sees as current. */
export const TEXT_STAGE_ORDER = ['acquisition', 'extraction', 'understanding', 'chunking', 'analysis', 'assembly'] as const;

/** The live job graph for the currently planned build (rows for planned job keys only). */
export interface BuildJobGraph {
  jobs: TextJobView[];
  plannedTotal: number;
  plannedPerSource: ReadonlyMap<string, number>;
}

/** Rewrites a pre-v2 build-input record so later curation cannot invalidate an accepted build. */
export function upgradeBuildInputRecord(state: CohortWorkspace): CohortWorkspace {
  if (!state.processing || matchBuildInput(state) !== 'legacy') return state;
  return { ...state, processing: { ...state.processing, buildInputFingerprint: computeBuildInputFingerprint(state) } };
}

/**
 * The only function that decides build status, source states and the build-related journey step.
 *
 * 1. An accepted build that matches the current inputs is ready, whatever the job table says.
 * 2. Otherwise a supplied job graph describes progress; it never yields `ready` on its own.
 * 3. Otherwise a stale `ready` claim is withdrawn.
 * The journey step then follows the build, so every cross-region invariant holds by construction.
 */
export function settleBuildLifecycle(state: CohortWorkspace, graph?: BuildJobGraph): CohortWorkspace {
  const next = structuredClone(state);
  const processing = next.processing;
  const started = next.journey ? next.journey.processingStarted : next.sources.length > 0;

  if (hasAcceptedCurrentBuild(next)) {
    if (matchBuildInput(next) === 'legacy') processing.buildInputFingerprint = computeBuildInputFingerprint(next);
    processing.status = 'ready';
    processing.stage = 'done';
    processing.error = null;
    if (graph) processing.jobs = graph.jobs.filter(job => job.status === 'accepted');
    next.sources = next.sources.map(source => ({ ...source, state: 'ready' }));
  } else if (graph) {
    applyJobGraph(next, graph);
  } else if (processing.status === 'ready') {
    const resume = started && next.sources.length > 0;
    next.processing = { ...processing, status: resume ? 'queued' : 'idle', stage: resume ? 'acquisition' : 'done', error: null };
  }

  settleJourney(next);
  return next;
}

function applyJobGraph(next: CohortWorkspace, graph: BuildJobGraph): void {
  const { jobs } = graph;
  const failed = jobs.find(job => job.status === 'failed');
  const canceled = jobs.some(job => job.status === 'canceled');
  const pending = TEXT_STAGE_ORDER.find(stage => jobs.some(job => job.stage === stage && job.status !== 'accepted'));
  next.sources = next.sources.map(source => {
    const own = jobs.filter(job => job.sourceId === source.id);
    const expected = graph.plannedPerSource.get(source.id) ?? 0;
    const state = own.some(job => job.status === 'canceled') ? 'stale'
      : own.some(job => job.status === 'failed') ? 'failed'
      : expected > 0 && own.length === expected && own.every(job => job.status === 'accepted') ? 'ready'
      : own.some(job => job.status === 'running') ? 'processing'
      : 'queued';
    return { ...source, state };
  });
  // All planned jobs accepted but no accepted build record yet: assembly projection is still pending.
  next.processing = {
    ...next.processing,
    jobs,
    status: failed ? 'failed' : canceled ? 'idle' : jobs.length ? 'queued' : 'idle',
    stage: graph.plannedTotal === 0 ? 'done' : pending ?? (jobs.length ? 'assembly' : 'acquisition'),
    error: failed?.error ?? (canceled ? 'PROCESSING_CANCELED' : null),
  };
}

function settleJourney(next: CohortWorkspace): void {
  const journey = next.journey;
  if (!journey) return;
  const complete = isBuildComplete(next);
  const resume = journey.processingStarted && next.sources.length > 0 ? 'processing' : 'material_input';
  if (journey.step === 'published') {
    if (next.release?.status !== 'released') journey.step = complete ? 'ready' : next.lessons.length > 0 ? 'review' : resume;
    return;
  }
  if (journey.step === 'ready' && !complete) journey.step = resume;
  if (journey.step === 'processing') {
    if (complete) journey.step = 'ready';
    else if (!journey.processingStarted) journey.step = 'material_input';
  }
  if (journey.step === 'review' && !complete && next.lessons.length === 0) journey.step = resume;
}
