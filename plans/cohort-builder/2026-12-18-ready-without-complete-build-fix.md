# Fix: READY_WITHOUT_COMPLETE_BUILD banner on deterministic (client-built) cohorts

## Symptom
Creating a cohort from YouTube sources on undone.one shows "Something got out of sync while building your cohort" and the ready view reads "In progress / Build not complete", with 4 sources, 4 pieces and 4 lessons present. Console: `workspace invariants violated: READY_WITHOUT_COMPLETE_BUILD`.

## Root cause
1. Transcripts are unavailable (`/api/import/youtube/transcript` returns 404 by design), so sources fall back to metadata-only text with `locations`. `canRunDeterministicPipeline` is therefore true.
2. `begin_material_processing` runs `runDeterministicPipeline` (`shared/cohort-builder/client-pipeline.ts`). It builds the whole curriculum synchronously and sets `journey.step='ready'`, `processing.status='ready'`, `processing.driver='durable'`, sources `ready`, with **no job rows** (`processing.jobs` undefined).
3. The canonical transaction then calls `reconcileTextAction` (`server/cohort-builder/text-action-jobs.ts`), which always finishes with `textJobStatus(tx, workspaceId, next)`.
4. `enqueueTextJobPlanInTransaction` correctly skips enqueuing for an all-ready workspace, but `textJobStatus` (`server/cohort-builder/text-job-status.ts`) still recomputes from the empty `cohort_text_jobs` table: `done=false`, so processing becomes `idle` and every source becomes `queued`. The journey step stays `ready`.
5. `isBuildComplete` is now false while `step==='ready'`, which trips the invariant.

Note: this corrects the earlier hypothesis that jobs were enqueued. The enqueue is already skipped. The downgrade comes from `textJobStatus` alone.

## Fix (server, smallest deterministic change)
In `textJobStatus`, after loading `rows`, return `state` unchanged when no job rows exist for the planned graph and the snapshot is already a complete deterministic build:

```ts
if (rows.rows.length === 0 && isBuildComplete(state)) return state;
```

Why this is safe:
- `isBuildComplete` with no `processing.jobs` requires status `ready`, stage `done`, matching source and build-input fingerprints, all sources `ready` and at least one lesson. Any later edit (source text/version, intent, audience, minutes, pinned lessons) changes a fingerprint, so the guard stops matching and the normal job-graph path runs.
- Durable builds always have job rows, so they never take this branch.
- It reuses the existing single authority (`isBuildComplete`) instead of adding a new flag.

Import `isBuildComplete` from `@/src/modules/cohort-builder/shared/cohort-builder/creation-state`.

## Steps
1. Add the guard in `text-job-status.ts` (one import, one line plus a comment).
2. Add a regression test in `server/cohort-builder/__tests__` (next to the existing text-job-status tests): a deterministic-complete workspace with zero job rows keeps `processing.status==='ready'` and sources `ready`; then changing `audience` (fingerprint mismatch) falls through to the normal path and yields `queued`/`idle`.
3. Add an invariant-level test: `reconcileTextAction` on `begin_material_processing` with a deterministic workspace returns a state where `validateWorkspaceInvariants(...).valid === true`.
4. Run `npx vitest run src/modules/cohort-builder` and `npx tsc --noEmit --incremental false`.
5. Update `src/modules/cohort-builder/MEMORY.md` (text-job-status contract: no-job deterministic builds pass through) and add one line to `MEMORY/06_STATUS_AND_CHANGELOG.md`.
6. Deploy. Existing broken workspaces self-heal only if their fingerprints still match; otherwise the learner uses the banner's "Open sources" to rebuild.

## Out of scope / follow-ups
- Whether the browser should skip the deterministic path when the durable driver is active (left alone: the server is the single source of truth).
- The `/cohort/content-bott…` 500 in the console is unrelated and not investigated.

## Verification still needed
Confirm against the failing workspace that `cohort_text_jobs` has zero rows for it and `processing.driver==='durable'`. If rows exist, the root cause differs and this plan must be revisited.
