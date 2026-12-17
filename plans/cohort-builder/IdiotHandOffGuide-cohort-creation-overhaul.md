# IdiotHandOffGuide — Cohort creation build-lifecycle overhaul

## A. Execution contract

**Outcome.** Cohort creation reaches a consistent state on every path: the browser-built (deterministic) build, the server-built (durable job graph) build, discovery, generated guides, and any future source kind or stage. One function decides build status, source states and the build-related journey step. Invariants are enforced when a commit happens, not only when the page renders. A path-agnostic scenario suite runs the real commit sequence and the real durable worker after every step.

**Scope.** `src/modules/cohort-builder/**` plus one guard in `src/server/infrastructure/db/postgres/repositories/interaction.repo.ts`. No schema, migration, dependency or UI change.

**Repository facts**

| Item | Value |
|---|---|
| Root | `D:\ThisPC\Documents\SideQuestHQ\undone-site` (paths below are relative to it) |
| Baseline branch | `fix/cohort-deterministic-build-ready` |
| Baseline commit | `86bdb6368ec1f7302a017090ed0d65b743496c03` |
| Uncommitted work at authoring time | none |
| Runtime | Node, npm, Vitest 4, PGlite 0.4.3 (all already installed) |
| Shell | Git Bash or PowerShell; commands below are shell-neutral |

**Readiness: READY.** "Ready" means fully specified. I applied every edit in a scratch worktree and ran the checks; those results are listed in section F. Your own run is still required.

**Required inputs.** None. No secrets, no network.

**Executor sequence**
1. Check the baseline: run `git rev-parse HEAD` and `git status --short`. HEAD must be `86bdb636…` or a descendant that has not modified the target files. If a target file changed, compare it against the `old` blocks in section D and stop on any mismatch.
2. Apply steps S1–S13 in order, using the supplied code exactly.
3. Run checks V1–V5 and compare the results with the expected outcomes.
4. Report as described in section F.

**Failure rules**
- If a `Replace block` old text is not found exactly once, stop that step and every step that depends on it. Report the path and the mismatch.
- If a run was partially applied, each step's postcondition tells you whether it is already done. Verify those, then resume at the first unapplied step.
- If you hit a failure not covered here, report the exact error and the step ID. Do not improvise a fix.
- Do not push, merge or deploy. Each of those needs separate approval from the user.

### Why: root-cause analysis (observed, reproduced)

**Root cause.** Build state has several writers and several different definitions of "done":

| Writer | Decides "done" by |
|---|---|
| `runDeterministicPipeline` → `projectAcceptedBuildCompletion` | Writes `status: 'ready'` and `journey.step: 'ready'`; creates no job rows |
| `textJobStatus` (runs after every durable-driver commit) | Counts job rows: `jobs.length === keys.length && all accepted`; hard-coded `source.input ? 5 : 4` jobs per source |
| `isBuildComplete` | Fingerprints, plus "all jobs accepted" if any job views exist |
| Individual actions in `planCohortAction` | Write `processing` and `journey.step` ad hoc; nothing re-derives the step afterwards |

**Consequences.**
- These writers disagree, and `validateWorkspaceInvariants` only runs when the page renders. A contradictory snapshot is therefore committed, and the learner sees "Something got out of sync".
- Build-input fingerprints include learner lesson edits, so curation counts as "the build is invalid".

**Bugs reproduced in the authoring probe.** Each ran the real `planCohortAction` → `reconcileTextAction` sequence against PGlite.

| ID | Path | Steps | Observed on baseline |
|---|---|---|---|
| B1 | browser build | begin → state after reconcile | Fixed at baseline by commit `86bdb636`; the guard is replaced by S5 |
| B2 | browser build | ready → `edit_lesson` / `set_lesson_pin` / `add_lesson` | `READY_WITHOUT_COMPLETE_BUILD` banner |
| B3 | browser build | ready → review → edit lesson | Status `idle`, sources `queued`, nothing running ("needs rebuild" for a pure edit) |
| B4 | server build | drained → review → `edit_lesson` | Status `queued` forever with zero live jobs; `prepare_release` then fails with `PROCESSING_NOT_COMPLETE`, so the learner cannot launch |
| B5 | server build | begin → cancel → `retry_processing` | Canceled jobs never requeue; the build is stranded |
| B6 | server build | any | Displayed current stage depends on `ORDER BY createdAt, id` with random UUIDs (`stage: 'analysis'` while acquisition was queued) |

**Tests.** No existing test runs action → reconcile → status → worker → invariants across paths. The `journey-checkpoint6` test only passed because a pin followed by an edit happened to requeue assembly over two commits (see S11). Hand-built fixtures with fake fingerprints asserted contradictory states (S12).

### Design decisions

- **D1 — accepted build record is the authority.** A build is complete when the stored `processing.sourceFingerprint` and `processing.buildInputFingerprint` match the current inputs and lessons exist (`hasAcceptedCurrentBuild`). Job rows only describe progress of a build that is not yet accepted. They can never produce `ready`.
- **D2 — curation never invalidates a build.** Build-input fingerprint v2 covers sources and pedagogical parameters (intent, audience, daily minutes), not lesson overrides. `projectAcceptedLessons` already keeps authored and pinned lessons on every rebuild. The assembly job key (`text-job-plan.ts`) is unchanged, so no job-graph migration is needed.
- **D3 — one settle function.** `settleBuildLifecycle(state, graph?)` is applied to the output of:
  - `planCohortAction`
  - `planTextStage` and `planTextFailure` (snapshot driver)
  - `textJobStatus` (durable driver: every acceptance, failure, recovery and reconcile)

  After settling, the journey step follows the build:
  - `ready` without a complete build → `processing`, or `material_input` if processing hasn't started or there are no sources
  - `processing` with a complete build → `ready`
  - `review` with no lessons → back the same way
  - `published` without a release → `ready` or `review`
- **D4 — invariants enforced at commit.** `assertWorkspaceInvariants` runs before every cohort snapshot write: the action commit in `interaction.repo.ts` and `commitTextProjection`. A violation now aborts the transaction with `WORKSPACE_INVARIANT_VIOLATION:<codes>` instead of persisting. Because every writer settles first, this should never fire; it is a tripwire for future bugs.
- **D5 — legacy records.** A stored v1 build-input fingerprint is upgraded to v2 before the next action applies (`upgradeBuildInputRecord`), and also by `settleBuildLifecycle`. So the first curation after deploy does not invalidate an existing build. Snapshots with no build-input record keep the existing rule: their explicit `ready`/`done` status vouches for them.
- **D6 — retry requeues canceled jobs.** `retry_processing` and `begin_material_processing` already requeue failed jobs; they now requeue canceled jobs too (fixes B5).
- **D7 — deterministic current stage.** The current stage is the first stage in `TEXT_STAGE_ORDER` that has unaccepted work (fixes B6). Per-source expected job counts come from `planTextJobs`, not a hard-coded 5 or 4, so new stages or source kinds need no change here.

## B. Requirements and acceptance map

| ID | Observable behaviour | Steps | Verification |
|---|---|---|---|
| R1 | A browser-built cohort is ready, with no banner, after the durable reconcile | S1–S5, S7 | V1 (scenario "browser-built cohort…") |
| R2 | Editing, pinning or adding lessons at ready or in review keeps the build complete and releasable, on both paths | S1, S2, S7 | V1 (curating at ready / in review ×2 paths) |
| R3 | A server build always progresses: a queued/processing status always has a live job; cancel then retry completes | S5, S6, S7 | V1 (liveness check on every step; cancel→retry) |
| R4 | Preference changes and added sources rebuild and return to ready on both paths | S2–S5 | V1 |
| R5 | Removing the only source returns to material input with an idle build | S2, S3 | V1 |
| R6 | No snapshot that violates an invariant can be committed | S1, S8, S9 | V1 (invariants asserted after every commit and tick), V3 |
| R7 | Pre-v2 build records survive the first curation after deploy | S1, S2, S4 | V1 (legacy upgrade), V2 |
| R8 | Random action sequences never break an invariant or strand a build | all | V1 (randomized, 12 seeds × 14 steps) |
| R9 | No regression elsewhere | all | V3, V4 |
| R10 | Memory and changelog updated per repo rules | S13 | inspection |

**Deferred, not covered by this handoff**

- **DF1 — `have_goal` routing.** `choose_starting_point { choice: 'have_goal' }` sets `branch: 'find_material'` and `step: 'discovery'` (`contracts.ts` around lines 400 and 415). `goal_setup` is never assigned anywhere. It is unclear whether this is intentional (MEMORY says the `GoalStageView` was deleted). Blocked on a product decision.
- **DF2 — preference changes on browser-built YouTube cohorts.** A preference change routes to the server pipeline instead of rebuilding in the browser. For YouTube sources without transcripts, server acquisition may fail where the browser build succeeded. This is unverified: the scenario suite has no network providers, and the check needs the transcript provider or a fixture.
- **DF3 — test-suite consolidation.** The suite still has milestone-named files (`journey-checkpoint2…6*.test.ts`) and hand-built fixtures. Folding them into behaviour specs needs a per-test review and is not specified here. The new scenario suite (S7) is the reference for new behaviour tests: a new source kind, action or stage gets a scenario there.
- **DF4 — lint.** The `no-explicit-any` error at `text-job-scheduler.ts:57` existed before this change; this handoff doesn't touch that line.

## C. File-change manifest

| Path | Operation | Step |
|---|---|---|
| `src/modules/cohort-builder/shared/cohort-builder/creation-state.ts` | modify (3 block edits) | S1 |
| `src/modules/cohort-builder/shared/cohort-builder/build-lifecycle.ts` | create | S2 |
| `src/modules/cohort-builder/shared/cohort-builder/contracts.ts` | modify (2 block edits) | S3 |
| `src/modules/cohort-builder/server/cohort-builder/text-pipeline.ts` | modify (3 block edits) | S4 |
| `src/modules/cohort-builder/server/cohort-builder/text-job-status.ts` | modify (1 block edit) | S5 |
| `src/modules/cohort-builder/server/cohort-builder/text-job-scheduler.ts` | modify (2 block edits) | S6 |
| `src/modules/cohort-builder/server/cohort-builder/__tests__/creation-scenarios.test.ts` | create | S7 |
| `src/modules/cohort-builder/server/cohort-builder/text-projection-commit.ts` | modify (1 block edit) | S8 |
| `src/server/infrastructure/db/postgres/repositories/interaction.repo.ts` | modify (2 block edits) | S9 |
| `src/modules/cohort-builder/shared/cohort-builder/__tests__/build-lifecycle.test.ts` | create | S10 |
| `src/modules/cohort-builder/server/cohort-builder/__tests__/journey-checkpoint6-acceptance.test.ts` | modify (1 block edit) | S11 |
| `src/modules/cohort-builder/shared/cohort-builder/__tests__/contracts.test.ts` | modify (1 block edit) | S12 |
| `src/modules/cohort-builder/shared/cohort-builder/__tests__/creation-cleanup.test.ts` | modify (2 block edits) | S12 |
| `src/modules/cohort-builder/MEMORY.md` | modify (1 block edit) | S13 |
| `MEMORY/06_STATUS_AND_CHANGELOG.md` | append 1 line | S13 |

No lockfile, migration or generated output changes. The existing `server/cohort-builder/__tests__/text-job-status-deterministic.test.ts` stays as it is and must still pass.

## D. Ordered implementation steps

### S1 — `creation-state.ts`: single authority, fingerprint v2, commit assertion
**Prerequisites:** none. **Target:** `src/modules/cohort-builder/shared/cohort-builder/creation-state.ts`.

**S1a — Replace block.** This removes the job-based completion helpers; job rows no longer decide completion.

Old:
```ts
import type {
  CohortWorkspace,
  CohortSource,
} from './contracts';

export interface WorkspaceInvariantReport { valid: boolean; violations: string[]; }

type JobItem = NonNullable<CohortWorkspace['processing']['jobs']>[number];

function jobMatchesSourceVersion(job: JobItem, source: CohortSource): boolean {
  if (job.sourceId !== source.id) return false;
  const jobSourceVersion = (job as { sourceVersion?: number }).sourceVersion;
  return jobSourceVersion === undefined || jobSourceVersion === source.version;
}

function areAllJobsAcceptedForSources(
  sources: CohortSource[],
  jobs: JobItem[]
): boolean {
  for (const source of sources) {
    const ownJobs = jobs.filter(j => jobMatchesSourceVersion(j, source));
    const uJobs = ownJobs.filter(j =>
      ['acquisition', 'extraction', 'understanding'].includes(j.stage)
    );
    if (
      uJobs.length === 0 ||
      uJobs.some(j => j.status !== 'accepted')
    ) {
      return false;
    }
    const cJobs = ownJobs.filter(j => j.stage === 'chunking');
    if (
      cJobs.length === 0 ||
      cJobs.some(j => j.status !== 'accepted')
    ) {
      return false;
    }
    const aJobs = ownJobs.filter(j => j.stage === 'analysis');
    if (
      aJobs.length === 0 ||
      aJobs.some(j => j.status !== 'accepted')
    ) {
      return false;
    }
  }
  const assemblyJobs = jobs.filter(
    j => j.stage === 'assembly' || j.sourceId === null
  );
  if (
    assemblyJobs.length === 0 ||
    assemblyJobs.some(j => j.status !== 'accepted')
  ) {
    return false;
  }
  return true;
}
```
New:
```ts
import type { CohortWorkspace } from './contracts';

export interface WorkspaceInvariantReport { valid: boolean; violations: string[]; }
```

**S1b — Replace block.** Fingerprint v2, the legacy formula, `matchBuildInput`, `hasAcceptedCurrentBuild`, and a new `isBuildComplete`.

Old:
```ts
/**
 * Full build-input fingerprint covering sources, pedagogical parameters, and pinned/manual lesson overrides.
 */
export function computeBuildInputFingerprint(
  state: Pick<
    CohortWorkspace,
    'sources' | 'intent' | 'audience' | 'dailyMinutes' | 'lessons'
  >
): string {
  const sortedSources = [...(state.sources ?? [])]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map(source => [source.id, source.version, source.input ?? null, source.text, source.locations ?? [], source.provenance ?? null]);
  const overrides = (state.lessons ?? [])
    .filter(
      lesson =>
        lesson.manualOverride ||
        lesson.pinned ||
        !lesson.id.startsWith('grounded:')
    )
    .map(lesson => [
      lesson.id,
      lesson.version,
      lesson.title,
      lesson.objective,
      lesson.pinned,
      lesson.sourceChunkIds,
    ]);
  return sha256(
    JSON.stringify({
      sources: sortedSources,
      intent: (state.intent ?? '').trim(),
      audience: (state.audience ?? '').trim(),
      dailyMinutes: state.dailyMinutes ?? 30,
      overrides,
    })
  );
}

/**
 * Single authoritative check for whether a cohort workspace has a complete, accepted build.
 */
export function isBuildComplete(workspace: CohortWorkspace): boolean {
  const sources = workspace.sources ?? [];
  const lessons = workspace.lessons ?? [];
  const processing = workspace.processing;
  if (!processing) return false;
  if (processing.status !== 'ready') return false;
  if (processing.stage !== 'done') return false;
  if (processing.sourceFingerprint !== computeSourceEvidenceFingerprint(workspace)) return false;
  if (processing.buildInputFingerprint && processing.buildInputFingerprint !== computeBuildInputFingerprint(workspace)) return false;
  if (sources.length === 0) return false;
  if (sources.some(s => (s.state as string) !== 'ready')) return false;
  if (lessons.length === 0) return false;

  const jobs = processing.jobs;
  if (jobs && jobs.length > 0) {
    return areAllJobsAcceptedForSources(sources, jobs);
  }
  return true;
}
```
New:
```ts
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
```

**S1c — Replace block.** Append the commit assertion. The old block is the end of `validateWorkspaceInvariants` and is unique in the file.

Old:
```ts
  return {
    valid: violations.length === 0,
    violations,
  };
}
```
New:
```ts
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
```

**Postcondition.** The file exports `computeBuildInputFingerprint`, `computeLegacyBuildInputFingerprint`, `matchBuildInput`, `hasAcceptedCurrentBuild`, `isBuildComplete`, `isBuildStale`, `validateWorkspaceInvariants` and `assertWorkspaceInvariants`. `areAllJobsAcceptedForSources` no longer exists.

### S2 — Create `src/modules/cohort-builder/shared/cohort-builder/build-lifecycle.ts`
**Prerequisites:** S1. The file must not exist.
```ts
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
```
**Postcondition.** The file exists with exports `settleBuildLifecycle`, `upgradeBuildInputRecord`, `TEXT_STAGE_ORDER`, `BuildJobGraph` and `TextJobView`.

### S3 — `contracts.ts`: every action commits a settled snapshot
**Prerequisites:** S2. **Target:** `src/modules/cohort-builder/shared/cohort-builder/contracts.ts`.

**S3a — Replace block.** Old:
```ts
import { isBuildComplete } from './creation-state';
import {
```
New:
```ts
import { isBuildComplete } from './creation-state';
import { settleBuildLifecycle, upgradeBuildInputRecord } from './build-lifecycle';
import {
```

**S3b — Replace block.** Old:
```ts
export function planCohortAction(state: CohortWorkspace, actionInput: unknown, context: CohortActionContext): DomainActionPlan<CohortWorkspace> {
  const action = cohortActionSchema.parse(actionInput);
```
New:
```ts
/** Every cohort action commits a settled snapshot: build status, source states and journey step agree. */
export function planCohortAction(state: CohortWorkspace, actionInput: unknown, context: CohortActionContext): DomainActionPlan<CohortWorkspace> {
  const plan = planCohortActionTransition(upgradeBuildInputRecord(state), actionInput, context);
  return { ...plan, nextState: settleBuildLifecycle(plan.nextState) };
}

function planCohortActionTransition(state: CohortWorkspace, actionInput: unknown, context: CohortActionContext): DomainActionPlan<CohortWorkspace> {
  const action = cohortActionSchema.parse(actionInput);
```
**Postcondition.** `planCohortAction` is a two-line wrapper. The rest of the former body is unchanged inside `planCohortActionTransition`.

### S4 — `text-pipeline.ts`: snapshot-driver outputs are settled
**Prerequisites:** S2. **Target:** `src/modules/cohort-builder/server/cohort-builder/text-pipeline.ts`.

**S4a — Replace block.** Old:
```ts
import { sha256 } from '@/src/modules/cohort-builder/shared/cohort-builder/hash';
import {
```
New:
```ts
import { sha256 } from '@/src/modules/cohort-builder/shared/cohort-builder/hash';
import { settleBuildLifecycle } from '@/src/modules/cohort-builder/shared/cohort-builder/build-lifecycle';
import {
```

**S4b — Replace block.** Old:
```ts
  return { nextState: next, changed: [], invalidated: [], summary: `Text ${action.stage} accepted.`, undoable: false };
```
New:
```ts
  return { nextState: settleBuildLifecycle(next), changed: [], invalidated: [], summary: `Text ${action.stage} accepted.`, undoable: false };
```

**S4c — Replace block.** Old:
```ts
  return { nextState: next, changed: [], invalidated: [], summary: 'Text processing failed.', undoable: false };
```
New:
```ts
  return { nextState: settleBuildLifecycle(next), changed: [], invalidated: [], summary: 'Text processing failed.', undoable: false };
```

### S5 — `text-job-status.ts`: the job graph feeds the single authority
**Prerequisites:** S2. **Target:** `src/modules/cohort-builder/server/cohort-builder/text-job-status.ts`. This step replaces the baseline guard from commit `86bdb636`. `projectTextJobStatus`, below the replaced block, is untouched.

Old:
```ts
import { cohortTextJobViewSchema, cohortWorkspaceSchema, type CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { isBuildComplete } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-state';
import type { TextArtifactSql } from './text-artifacts';
import { planTextJobs } from './text-job-plan';
import type { TextJobTransactionPort } from './text-job-scheduler';
import { commitTextProjection } from './text-projection-commit';

/** Current graph only: bounded, no source bodies, no lease tokens or historical jobs. */
export async function textJobStatus(tx: TextArtifactSql, workspaceId: string, state: CohortWorkspace): Promise<CohortWorkspace> {
  const keys = planTextJobs(state).map(item => item.jobKey);
  const rows = await tx.query(`SELECT "id", "sourceId", "stage", "status", "attempts", "errorCode"
    FROM "cohort_text_jobs" WHERE "workspaceId" = $1 AND "jobKey" = ANY($2::text[])
    ORDER BY "createdAt", "id" LIMIT 505`, [workspaceId, keys]);
  // A browser-built (deterministic) build has no job rows by design; keep it ready while its fingerprints still match.
  if (rows.rows.length === 0 && isBuildComplete(state)) return state;
  const jobs = rows.rows.map(row => cohortTextJobViewSchema.parse({ id: row.id, sourceId: row.sourceId, stage: row.stage,
    status: row.status, attempts: Number(row.attempts), error: row.errorCode,
    // Automatic attempts are capped by TEXT_JOB_MAX_ATTEMPTS; a manual retry resets them.
    retryable: row.status === 'failed',
  }));
  const failed = jobs.find(job => job.status === 'failed');
  const canceled = jobs.some(job => job.status === 'canceled');
  const done = jobs.length > 0 && jobs.length === keys.length && jobs.every(job => job.status === 'accepted');
  const pending = jobs.find(job => job.status !== 'accepted');
  return { ...state, sources: state.sources.map(source => {
    const own = jobs.filter(job => job.sourceId === source.id);
    const status = own.some(job => job.status === 'canceled') ? 'stale' : own.some(job => job.status === 'failed') ? 'failed'
      : own.length === (source.input ? 5 : 4) && own.every(job => job.status === 'accepted') ? 'ready'
      : own.some(job => job.status === 'running') ? 'processing' : 'queued';
    return { ...source, state: status };
  }), processing: { ...state.processing, jobs,
    status: failed ? 'failed' : canceled ? 'idle' : done ? 'ready' : jobs.length ? 'queued' : 'idle',
    stage: done || !keys.length ? 'done' : pending?.stage ?? 'assembly',
    error: failed?.error ?? (canceled ? 'PROCESSING_CANCELED' : null),
  } };
}
```
New:
```ts
import { cohortTextJobViewSchema, cohortWorkspaceSchema, type CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { settleBuildLifecycle } from '@/src/modules/cohort-builder/shared/cohort-builder/build-lifecycle';
import type { TextArtifactSql } from './text-artifacts';
import { planTextJobs } from './text-job-plan';
import type { TextJobTransactionPort } from './text-job-scheduler';
import { commitTextProjection } from './text-projection-commit';

/** Loads the current graph's job rows (bounded, no source bodies or lease tokens) and settles the workspace. */
export async function textJobStatus(tx: TextArtifactSql, workspaceId: string, state: CohortWorkspace): Promise<CohortWorkspace> {
  const planned = planTextJobs(state);
  const plannedPerSource = new Map<string, number>();
  for (const intent of planned) {
    if (intent.sourceId !== null) plannedPerSource.set(intent.sourceId, (plannedPerSource.get(intent.sourceId) ?? 0) + 1);
  }
  const rows = await tx.query(`SELECT "id", "sourceId", "stage", "status", "attempts", "errorCode"
    FROM "cohort_text_jobs" WHERE "workspaceId" = $1 AND "jobKey" = ANY($2::text[])
    ORDER BY "createdAt", "id" LIMIT 505`, [workspaceId, planned.map(item => item.jobKey)]);
  const jobs = rows.rows.map(row => cohortTextJobViewSchema.parse({ id: row.id, sourceId: row.sourceId, stage: row.stage,
    status: row.status, attempts: Number(row.attempts), error: row.errorCode,
    // Automatic attempts are capped by TEXT_JOB_MAX_ATTEMPTS; a manual retry resets them.
    retryable: row.status === 'failed',
  }));
  return settleBuildLifecycle(state, { jobs, plannedTotal: planned.length, plannedPerSource });
}
```

### S6 — `text-job-scheduler.ts`: an explicit retry or begin requeues canceled jobs
**Prerequisites:** none. **Target:** `src/modules/cohort-builder/server/cohort-builder/text-job-scheduler.ts`.

**S6a — Replace block.** Old:
```ts
      if (existing.status === 'superseded' || (retryFailed && existing.status === 'failed')) {
```
New:
```ts
      if (existing.status === 'superseded' || (retryFailed && (existing.status === 'failed' || existing.status === 'canceled'))) {
```

**S6b — Replace block.** Old:
```ts
  // 5. Un-supersede previously superseded (and explicitly retried failed) jobs in one query
  if (toUnsupersede.length > 0) {
    const allowedStatuses = retryFailed ? ['superseded', 'failed'] : ['superseded'];
```
New:
```ts
  // 5. Requeue superseded jobs, plus failed or canceled ones on an explicit retry/begin, in one query
  if (toUnsupersede.length > 0) {
    const allowedStatuses = retryFailed ? ['superseded', 'failed', 'canceled'] : ['superseded'];
```

### S7 — Create `src/modules/cohort-builder/server/cohort-builder/__tests__/creation-scenarios.test.ts`
**Prerequisites:** S1–S6. The file must not exist.

This is the path-agnostic behaviour spec. To cover a new source kind, action or stage, add a scenario or a `pool` entry here; the invariant and liveness checks apply automatically.
```ts
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { cohortWorkspaceSchema, planCohortAction, type CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { initialCohort } from '@/src/modules/cohort-builder/shared/cohort-builder/intake';
import {
  computeLegacyBuildInputFingerprint,
  isBuildComplete,
  validateWorkspaceInvariants,
} from '@/src/modules/cohort-builder/shared/cohort-builder/creation-state';
import type { TextArtifactSql } from '../text-artifacts';
import type { TextJobTransactionPort } from '../text-job-scheduler';
import { reconcileTextAction } from '../text-action-jobs';
import { runDurableTextJobTick } from '../durable-text-worker';

/**
 * Path-agnostic creation scenarios. Every step runs the production commit sequence
 * (planCohortAction -> reconcileTextAction -> persist) and, for server builds, the real durable
 * worker. After every commit and every worker tick the harness asserts:
 *   - cross-region invariants (validateWorkspaceInvariants)
 *   - liveness: a queued/processing build always has a queued or running job to make progress.
 * A new source kind, stage or action only needs a scenario here; the checks stay the same.
 */

const sqlFile = (name: string) => readFileSync(new URL(`../../../../../../prisma/sql/interaction/${name}`, import.meta.url), 'utf8');
const WORKSPACE_ID = '11111111-1111-4111-8111-111111111111';
const RAFT = 'Raft achieves consensus via leader election and log replication. Quorums overlap on every committed entry.';
const PAXOS = 'Paxos reaches agreement with proposers, acceptors and learners. A majority quorum accepts each ballot.';
// Claims compare dueAt with a JS timestamp; one day ahead is past every dueAt whatever the DB session time zone.
const workerNow = () => new Date(Date.now() + 86_400_000);

type Action = Record<string, unknown> & { type: string };

async function createHarness(initial: CohortWorkspace = startWorkspace()) {
  const db = new PGlite();
  await db.exec(`
    CREATE TABLE "interaction_workspaces" ("id" TEXT PRIMARY KEY, "snapshot" JSONB NOT NULL, "lifecycle" TEXT NOT NULL DEFAULT 'active',
      "domainId" TEXT DEFAULT 'cohort', "revision" INTEGER NOT NULL DEFAULT 0, "sequence" INTEGER NOT NULL DEFAULT 0,
      "contextEpoch" INTEGER NOT NULL DEFAULT 0, "updatedAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE "interaction_events" ("id" TEXT PRIMARY KEY, "workspaceId" TEXT NOT NULL, "sequence" INTEGER NOT NULL,
      "protocolVersion" INTEGER NOT NULL DEFAULT 1, "type" TEXT NOT NULL, "revision" INTEGER, "payload" JSONB NOT NULL,
      "createdAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP);`);
  await db.exec(sqlFile('interaction-s3-storage.sql'));
  await db.exec(sqlFile('interaction-journey-stages.sql'));
  await db.query(`INSERT INTO "interaction_workspaces" ("id", "snapshot") VALUES ($1, $2::jsonb)`, [WORKSPACE_ID, JSON.stringify(initial)]);

  const sql: TextArtifactSql = { query: async (statement, parameters) => db.query<Record<string, unknown>>(statement, parameters) };
  const transaction: TextJobTransactionPort = {
    transaction: work => db.transaction(tx => work({ query: async (statement, parameters) => tx.query<Record<string, unknown>>(statement, parameters) })),
  };
  let actionCount = 0;

  async function load() {
    const row = (await db.query<{ snapshot: unknown; revision: number }>(
      `SELECT "snapshot", "revision" FROM "interaction_workspaces" WHERE "id" = $1`, [WORKSPACE_ID])).rows[0];
    return { state: cohortWorkspaceSchema.parse(row.snapshot), revision: Number(row.revision) };
  }

  async function check(label: string) {
    const { state } = await load();
    const report = validateWorkspaceInvariants(state);
    expect(report.violations, `${label}: invariants`).toEqual([]);
    if (state.processing.driver === 'durable' && ['queued', 'processing'].includes(state.processing.status)) {
      const live = await db.query(`SELECT 1 FROM "cohort_text_jobs" WHERE "workspaceId" = $1 AND "status" IN ('queued', 'running')`, [WORKSPACE_ID]);
      expect(live.rows.length, `${label}: a ${state.processing.status} build has no live job`).toBeGreaterThan(0);
    }
    return state;
  }

  /** Production commit sequence; domain errors are returned so randomized runs can skip invalid actions. */
  async function commit(action: Action): Promise<{ state: CohortWorkspace } | { error: string }> {
    const { state, revision } = await load();
    let next: CohortWorkspace;
    try {
      const plan = planCohortAction(state, action, {
        actionId: `action-${++actionCount}`, workspaceId: WORKSPACE_ID,
        expectedRevision: revision, currentRevision: revision, entityVersions: new Map(),
      });
      next = cohortWorkspaceSchema.parse(await transaction.transaction(tx => reconcileTextAction(tx, WORKSPACE_ID, plan.nextState, action)));
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
    await db.query(`UPDATE "interaction_workspaces" SET "snapshot" = $1::jsonb, "revision" = "revision" + 1 WHERE "id" = $2`,
      [JSON.stringify(next), WORKSPACE_ID]);
    return { state: await check(`after ${action.type}`) };
  }

  async function act(action: Action): Promise<CohortWorkspace> {
    const result = await commit(action);
    if ('error' in result) throw new Error(`${action.type} failed: ${result.error}`);
    return result.state;
  }

  /** Runs the real durable worker until it has nothing left to claim. */
  async function drain(): Promise<CohortWorkspace> {
    for (let tick = 0; tick < 60; tick++) {
      const result = await runDurableTextJobTick({
        sql, transaction, workerId: 'scenario-worker', leaseMs: 60_000, now: workerNow,
        loadWorkspace: async () => (await load()).state,
      });
      await check(`worker tick ${tick} (${result.status})`);
      if (result.status === 'idle') return (await load()).state;
    }
    throw new Error('durable worker did not become idle');
  }

  return { act, commit, drain, load, close: () => db.close() };
}

function startWorkspace(): CohortWorkspace {
  const workspace = initialCohort('Distributed consensus');
  workspace.journey = { version: 1, step: 'material_input', branch: 'have_material', processingStarted: false, intentVersion: 0 };
  return workspace;
}

const extracted = (label: string, text: string): Action =>
  ({ type: 'add_text_source', label, text, extraction: { text, locations: [{ start: 0, end: text.length }] } });
const serverText = (label: string, text: string): Action => ({ type: 'add_text_source', label, text });

function expectReady(state: CohortWorkspace) {
  expect(state.journey?.step).toBe('ready');
  expect(state.processing.status).toBe('ready');
  expect(isBuildComplete(state)).toBe(true);
}

describe('cohort creation scenarios (every path, every step settled)', () => {
  it('browser-built cohort is ready with no job rows', async () => {
    const h = await createHarness();
    try {
      await h.act(extracted('Raft', RAFT));
      expectReady(await h.act({ type: 'begin_material_processing' }));
    } finally { await h.close(); }
  });

  it('server-built cohort is ready after the durable worker drains', async () => {
    const h = await createHarness();
    try {
      await h.act(serverText('Raft', RAFT));
      const queued = await h.act({ type: 'begin_material_processing' });
      expect(queued.journey?.step).toBe('processing');
      expectReady(await h.drain());
    } finally { await h.close(); }
  });

  for (const path of ['browser', 'server'] as const) {
    const build = async (h: Awaited<ReturnType<typeof createHarness>>) => {
      await h.act(path === 'browser' ? extracted('Raft', RAFT) : serverText('Raft', RAFT));
      await h.act({ type: 'begin_material_processing' });
      return path === 'server' ? h.drain() : (await h.load()).state;
    };

    it(`${path}: curating lessons at ready keeps the build ready`, async () => {
      const h = await createHarness();
      try {
        const ready = await build(h);
        const lessonId = ready.lessons[0].id;
        expectReady(await h.act({ type: 'edit_lesson', lessonId, title: 'Edited at ready' }));
        expectReady(await h.act({ type: 'set_lesson_pin', lessonId, pinned: true }));
        expectReady(await h.act({ type: 'add_lesson', title: 'Extra lesson', objective: 'Extra objective' }));
      } finally { await h.close(); }
    });

    it(`${path}: curating lessons in review keeps the build complete and releasable`, async () => {
      const h = await createHarness();
      try {
        const ready = await build(h);
        await h.act({ type: 'open_review' });
        const edited = await h.act({ type: 'edit_lesson', lessonId: ready.lessons[0].id, title: 'Edited in review' });
        expect(edited.journey?.step).toBe('review');
        expect(isBuildComplete(edited)).toBe(true);
        const prepared = await h.act({ type: 'prepare_release', mode: 'private_activation' });
        expect(prepared.release?.status).toBe('prepared');
      } finally { await h.close(); }
    });

    it(`${path}: a preference change rebuilds on the server and returns to ready`, async () => {
      const h = await createHarness();
      try {
        await build(h);
        const queued = await h.act({ type: 'set_audience', audience: 'Staff engineers' });
        expect(queued.journey?.step).toBe('processing');
        expectReady(await h.drain());
      } finally { await h.close(); }
    });

    it(`${path}: adding a source to a ready cohort settles and completes`, async () => {
      const h = await createHarness();
      try {
        await build(h);
        await h.act(path === 'browser' ? extracted('Paxos', PAXOS) : serverText('Paxos', PAXOS));
        expectReady(await h.drain());
      } finally { await h.close(); }
    });

    it(`${path}: removing the only source returns to material input`, async () => {
      const h = await createHarness();
      try {
        const ready = await build(h);
        const emptied = await h.act({ type: 'remove_source', sourceId: ready.sources[0].id });
        expect(emptied.journey?.step).toBe('material_input');
        expect(emptied.processing.status).toBe('idle');
      } finally { await h.close(); }
    });
  }

  it('canceling a server build and retrying completes', async () => {
    const h = await createHarness();
    try {
      await h.act(serverText('Raft', RAFT));
      await h.act({ type: 'begin_material_processing' });
      const canceled = await h.act({ type: 'cancel_text_processing' });
      expect(canceled.processing.status).toBe('idle');
      await h.act({ type: 'retry_processing' });
      expectReady(await h.drain());
    } finally { await h.close(); }
  });

  it('a pre-v2 build record is upgraded before curation can invalidate it', async () => {
    const h = await createHarness();
    try {
      await h.act(extracted('Raft', RAFT));
      const ready = await h.act({ type: 'begin_material_processing' });
      const legacy = structuredClone(ready);
      legacy.processing.buildInputFingerprint = computeLegacyBuildInputFingerprint(legacy);
      const restarted = await createHarness(legacy);
      try {
        expectReady(await restarted.act({ type: 'edit_lesson', lessonId: legacy.lessons[0].id, title: 'Edited legacy' }));
      } finally { await restarted.close(); }
    } finally { await h.close(); }
  });

  it('randomized action sequences never break an invariant or strand a build', async () => {
    // Small deterministic PRNG (mulberry32) so failures replay exactly from the printed seed.
    const prng = (seed: number) => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
    };
    const pool: Array<(state: CohortWorkspace, random: () => number) => Action | null> = [
      () => extracted(`Note ${Math.random().toString(36).slice(2, 6)}`, PAXOS),
      () => serverText(`Server ${Math.random().toString(36).slice(2, 6)}`, RAFT),
      () => ({ type: 'begin_material_processing' }),
      () => ({ type: 'open_review' }),
      () => ({ type: 'open_materials' }),
      () => ({ type: 'retry_processing' }),
      () => ({ type: 'cancel_text_processing' }),
      (_, random) => ({ type: 'set_audience', audience: random() < 0.5 ? 'Beginners' : 'Experts' }),
      (_, random) => ({ type: 'set_daily_minutes', dailyMinutes: random() < 0.5 ? 30 : 45 }),
      () => ({ type: 'add_lesson', title: 'Learner lesson', objective: 'Learner objective' }),
      state => state.lessons[0] ? { type: 'edit_lesson', lessonId: state.lessons[0].id, title: 'Edited' } : null,
      state => state.lessons[0] ? { type: 'set_lesson_pin', lessonId: state.lessons[0].id, pinned: !state.lessons[0].pinned } : null,
      state => state.sources[0] ? { type: 'remove_source', sourceId: state.sources[0].id } : null,
      () => ({ type: 'prepare_release', mode: 'private_activation' }),
    ];
    for (let seed = 1; seed <= 12; seed++) {
      const random = prng(seed);
      const h = await createHarness();
      try {
        for (let step = 0; step < 14; step++) {
          if (random() < 0.25) { await h.drain(); continue; }
          const { state } = await h.load();
          const action = pool[Math.floor(random() * pool.length)](state, random);
          if (action) await h.commit(action);
        }
        const settled = await h.drain();
        if (settled.sources.length && settled.journey?.processingStarted && settled.processing.status === 'queued') {
          throw new Error(`seed ${seed}: build still queued after the worker went idle`);
        }
      } catch (error) {
        throw new Error(`seed ${seed}: ${error instanceof Error ? error.message : String(error)}`);
      } finally { await h.close(); }
    }
  }, 240_000);
});
```

### S8 — `text-projection-commit.ts`: assert before every worker-side snapshot write
**Prerequisites:** S1. **Target:** `src/modules/cohort-builder/server/cohort-builder/text-projection-commit.ts`.

Old:
```ts
import type { CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import type { TextArtifactSql } from './text-artifacts';

/** Caller holds the workspace lock and persists the job transition in this transaction. */
export async function commitTextProjection(tx: TextArtifactSql, workspaceId: string, state: CohortWorkspace,
  next: CohortWorkspace, revision: number, actionKey: string, summary: string): Promise<void> {
  const commit
```
New:
```ts
import type { CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { assertWorkspaceInvariants } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-state';
import type { TextArtifactSql } from './text-artifacts';

/** Caller holds the workspace lock and persists the job transition in this transaction. */
export async function commitTextProjection(tx: TextArtifactSql, workspaceId: string, state: CohortWorkspace,
  next: CohortWorkspace, revision: number, actionKey: string, summary: string): Promise<void> {
  assertWorkspaceInvariants(next);
  const commit
```

### S9 — `interaction.repo.ts`: assert before every cohort action commit
**Prerequisites:** S1. **Target:** `src/server/infrastructure/db/postgres/repositories/interaction.repo.ts`.

**S9a — Replace block.** Old:
```ts
import { cohortWorkspaceSchema } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
```
New:
```ts
import { cohortWorkspaceSchema } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { assertWorkspaceInvariants } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-state';
```

**S9b — Replace block.** This is inside `commitAction`, directly after the durable reconcile. Old:
```ts
          }) }, input.workspaceId, cohortWorkspaceSchema.parse(commitResult.state), (input.envelope as { action: unknown }).action) as State;
        }
```
New:
```ts
          }) }, input.workspaceId, cohortWorkspaceSchema.parse(commitResult.state), (input.envelope as { action: unknown }).action) as State;
        }
        if (workspace.domainId === 'cohort') {
          assertWorkspaceInvariants(cohortWorkspaceSchema.parse(commitResult.state));
        }
```
**Postcondition.** The assertion runs for both text drivers, before `tx.interactionWorkspace.update`.

### S10 — Create `src/modules/cohort-builder/shared/cohort-builder/__tests__/build-lifecycle.test.ts`
**Prerequisites:** S2. The file must not exist.
```ts
import { describe, expect, it } from 'vitest';
import { initialCohort } from '../intake';
import { runDeterministicPipeline } from '../client-pipeline';
import { settleBuildLifecycle, upgradeBuildInputRecord } from '../build-lifecycle';
import {
  computeBuildInputFingerprint,
  computeLegacyBuildInputFingerprint,
  isBuildComplete,
  validateWorkspaceInvariants,
} from '../creation-state';

const TEXT = 'Distributed systems coordinate multiple computers using messages and shared protocols.';

function ready() {
  const ws = initialCohort('Learn distributed systems');
  ws.sources = [{ id: 's', version: 0, label: 'Notes', text: TEXT, checksum: null, state: 'ready', locations: [{ start: 0, end: TEXT.length }] }];
  return runDeterministicPipeline(ws);
}

describe('settleBuildLifecycle', () => {
  it('keeps an accepted build ready through lesson curation', () => {
    const ws = ready();
    ws.lessons[0] = { ...ws.lessons[0], title: 'Curated', manualOverride: true, pinned: true };
    const settled = settleBuildLifecycle(ws);
    expect(isBuildComplete(settled)).toBe(true);
    expect(settled.journey?.step).toBe('ready');
  });

  it('withdraws a ready claim whose inputs changed and moves the journey back to processing', () => {
    const ws = ready();
    ws.audience = 'Experts';
    const settled = settleBuildLifecycle(ws);
    expect(settled.processing).toMatchObject({ status: 'queued', stage: 'acquisition' });
    expect(settled.journey?.step).toBe('processing');
    expect(validateWorkspaceInvariants(settled).valid).toBe(true);
  });

  it('never reports ready from job rows alone', () => {
    const ws = ready();
    ws.processing.sourceFingerprint = null;
    ws.processing.status = 'queued';
    const jobs = [{ id: 'j1', sourceId: 's', stage: 'acquisition' as const, status: 'accepted' as const, attempts: 1, error: null, retryable: false }];
    const settled = settleBuildLifecycle(ws, { jobs, plannedTotal: 1, plannedPerSource: new Map([['s', 1]]) });
    expect(settled.processing.status).toBe('queued');
    expect(settled.journey?.step).toBe('processing');
  });

  it('returns a published cohort whose release was invalidated to review', () => {
    const ws = ready();
    ws.journey!.step = 'published';
    ws.release = { status: 'draft' };
    expect(settleBuildLifecycle(ws).journey?.step).toBe('ready');
    ws.audience = 'Experts';
    expect(settleBuildLifecycle(ws).journey?.step).toBe('review');
  });

  it('upgrades a legacy build-input record without touching other fields', () => {
    const ws = ready();
    ws.processing.buildInputFingerprint = computeLegacyBuildInputFingerprint(ws);
    const upgraded = upgradeBuildInputRecord(ws);
    expect(upgraded.processing.buildInputFingerprint).toBe(computeBuildInputFingerprint(ws));
    expect({ ...upgraded.processing, buildInputFingerprint: undefined }).toEqual({ ...ws.processing, buildInputFingerprint: undefined });
  });
});
```

### S11 — `journey-checkpoint6-acceptance.test.ts`: assert the new contract (curation queues nothing)
**Prerequisites:** S1–S5. **Target:** `src/modules/cohort-builder/server/cohort-builder/__tests__/journey-checkpoint6-acceptance.test.ts`.

The old assertion relied on the accidental two-commit requeue described in bug B4.

Old:
```ts
      // Tick the re-queued assembly reconciliation job
      const reassemblyRes = await tick();
      expect(reassemblyRes.status).toBe('accepted');
```
New:
```ts
      // Curation never invalidates the accepted build, so no reassembly job is queued.
      const reassemblyRes = await tick();
      expect(reassemblyRes.status).toBe('idle');
```

### S12 — Fix contradictory fixtures
**Prerequisites:** S1–S5.

**S12a — `src/modules/cohort-builder/shared/cohort-builder/__tests__/contracts.test.ts`, Replace block.** The fixture claimed "ready" with a fake fingerprint and no sources; the settle step now correctly withdraws that claim. The fixture now provides a real accepted record. `computeSourceEvidenceFingerprint` is already imported on line 3.

Old:
```ts
    const ready = base(); ready.processing = { status: 'ready', stage: 'done', generation: 2, sourceFingerprint: 'a'.repeat(64), error: null };
```
New:
```ts
    const ready = base();
    ready.sources = [{ id: 's1', version: 0, label: 'Notes', text: 'Types narrow values.', checksum: null, state: 'ready' }];
    ready.processing = { status: 'ready', stage: 'done', generation: 2, sourceFingerprint: computeSourceEvidenceFingerprint(ready), error: null };
```

**S12b — `src/modules/cohort-builder/shared/cohort-builder/__tests__/creation-cleanup.test.ts`, Replace block.** Old:
```ts
      const ws=ready();ws.processing.status='queued';ws.processing.stage='analysis';
```
New:
```ts
      // A queued build has no accepted build record yet.
      const ws=ready();ws.processing.status='queued';ws.processing.stage='analysis';ws.processing.sourceFingerprint=null;
```

**S12c — same file, Replace block.** Old:
```ts
    expect(result.processing.jobs).toHaveLength(plan.length);expect(result.processing.status).toBe('ready');
```
New:
```ts
    // Every planned job is read; with no accepted build record yet, the build waits on assembly projection.
    expect(result.processing.jobs).toHaveLength(plan.length);
    expect(result.sources.every(source=>source.state==='ready')).toBe(true);
    expect(result.processing).toMatchObject({status:'queued',stage:'assembly'});
```

### S13 — Memory updates (repo rule: same turn as a contract change)

**S13a — `src/modules/cohort-builder/MEMORY.md`, Replace block.** Old (the line that starts `- Creation lifecycle:`, matched up to its first sentence):
```md
- Creation lifecycle: `src/modules/cohort-builder/shared/cohort-builder/creation-state.ts` owns current build completeness/staleness;
```
New:
```md
- Build lifecycle authority: `shared/cohort-builder/build-lifecycle.ts#settleBuildLifecycle` is the only decider of `processing.status/stage`, source states and the build-related journey step; it wraps `planCohortAction`, `planTextStage`/`planTextFailure` and `textJobStatus`. `creation-state.ts#hasAcceptedCurrentBuild` (fingerprints only) is the authority for "built"; job rows never yield `ready`. Build-input fingerprint v2 excludes lesson overrides (curation never invalidates a build); legacy v1 records are upgraded by `upgradeBuildInputRecord`. `assertWorkspaceInvariants` runs before every cohort snapshot write (`interaction.repo.ts#commitAction`, `commitTextProjection`). New paths, kinds or stages get a scenario in `server/cohort-builder/__tests__/creation-scenarios.test.ts` (real reconcile + durable worker, invariant and liveness checks every step).
- Creation lifecycle: `src/modules/cohort-builder/shared/cohort-builder/creation-state.ts` owns current build completeness/staleness;
```

**S13b — `MEMORY/06_STATUS_AND_CHANGELOG.md`, append this line at the end of the file:**
```md
- 2026-12-18 — Cohort build lifecycle overhaul: single settle authority (`build-lifecycle.ts`), fingerprint-v2 (curation no longer invalidates builds), commit-time invariant assertion, retry requeues canceled jobs, deterministic current stage; new path-agnostic scenario suite `creation-scenarios.test.ts`. Plan: plans/cohort-builder/IdiotHandOffGuide-cohort-creation-overhaul.md.
```

## E. Verification and failure handling

All commands run from the repository root.

| ID | Command | Expected | Proves |
|---|---|---|---|
| V1 | `npx vitest run src/modules/cohort-builder/server/cohort-builder/__tests__/creation-scenarios.test.ts` | `Tests  15 passed (15)` | R1–R8 |
| V2 | `npx vitest run src/modules/cohort-builder/shared/cohort-builder/__tests__/build-lifecycle.test.ts src/modules/cohort-builder/server/cohort-builder/__tests__/text-job-status-deterministic.test.ts` | `Tests  7 passed (7)` | R1, R6, R7 at unit level |
| V3 | `npx vitest run src/modules/cohort-builder src/server` | No failed tests. At authoring: 1329 passed, 2 skipped. | R9, R6 (repo path) |
| V4 | `npx tsc --noEmit --incremental false` | No output, exit 0 | R9 |
| V5 | `npx eslint src/modules/cohort-builder/shared/cohort-builder/build-lifecycle.ts src/modules/cohort-builder/shared/cohort-builder/creation-state.ts src/modules/cohort-builder/server/cohort-builder/text-job-status.ts src/modules/cohort-builder/server/cohort-builder/__tests__/creation-scenarios.test.ts src/modules/cohort-builder/shared/cohort-builder/__tests__/build-lifecycle.test.ts` | No problems | style |

**Optional proof that the suite catches the old bugs.** With S7 and S10 applied but S1–S6 reverted, V1 reports `7 failed | 8 passed` (measured at authoring). Don't leave the tree in that state.

**Known noise**
- `src/server/infrastructure/realtime/__tests__/dispatcher.test.ts > reclaims expired lease after worker dies` failed once at authoring and passed on re-run, both with and without this change. Treat it as flaky; re-run it once before reporting.
- The module suite takes about 2.5 minutes. Run it in the foreground with a timeout of at least 10 minutes.

**Failure triage**
- **V1 fails at an `invariants` label.** The message names the step (for example `after edit_lesson`) and the violation codes. Report both. Don't relax the assertion.
- **V1 fails with "has no live job".** A build was stranded. Report the step label and the seed if the failure came from the randomized test.
- **V3 fails in a file this change didn't touch.** Run the same file on the baseline commit in a separate worktree to separate pre-existing failures from new ones.
- **V4 or V3 fails with `Cannot find module '@/generated/prisma…'`.** The generated Prisma client is missing. Run `npx prisma generate`, then retry. This is an environment problem, not a change failure.

**Rollout risk (state it in the completion report).** Before this change, a contradictory snapshot was committed and shown with the banner. Now it is rejected with `WORKSPACE_INVARIANT_VIOLATION:*`. That cannot happen through the settled writers, but any future writer that bypasses `settleBuildLifecycle` will now fail loudly instead of corrupting state. Cohorts already stuck from bug B4 recover on their next action: the settle step re-derives the state, then the reconciler enqueues the missing jobs.

**Recovery.** Every change is a source edit inside git. `git checkout -- <paths from section C>` and deleting the three created files restores the baseline. Nothing irreversible is involved.

## F. Completion report contract

Report:
1. The step IDs applied (S1–S13), with any skipped step and the reason.
2. `git status --short` output.
3. V1–V5 commands with their actual pass/fail lines, plus any flaky re-run.
4. Blockers or mismatches, quoting the exact old-block text that did not match.
5. The deferred items DF1–DF4, restated as still open.

**Done** means S1–S13 applied and V1–V4 passing (V5 may report only the pre-existing DF4 error if extra files are linted). Anything less is reported as incomplete.

**Author validation (not your run).** At authoring time I applied every edit in this guide to a scratch git worktree of baseline `86bdb636`:
- V1: 15/15 passed.
- V2: the build-lifecycle tests 5/5 passed.
- V3 (`src/modules/cohort-builder` + `src/server`): 1329 passed, 2 skipped, 0 failed.
- V4: clean.
- V5: clean on the new and changed lines. The only lint error is the pre-existing `text-job-scheduler.ts:57` (DF4).
- Against the baseline sources, V1 failed 7 of 15 (bugs B2–B5 reproduced).

Not done at authoring:
- No run against real Postgres or a deployed environment.
- No browser check.
- No network-backed source kinds (PDF, web or YouTube with live providers) beyond the fixtures in the existing `journey-checkpoint6` suite.
