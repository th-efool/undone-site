# Cohort creation overhaul — audit synthesis and work packages

Date: 2026-11-29. Source: six parallel read-only audits (entry points, intake, workspace stages, chat, backend, baseline health).

Goal: anyone, from any background, goes from an idea, links, or files to a playable cohort in as few actions as possible. They never hit a dead end, never see internal jargon or raw error codes, and every failure gives them a way forward.

## Target flow (5 steps, 2 required clicks)
1. **Ask**: type a goal, or paste links, text, or a file into one box. Enter submits.
2. **Sources**: one view: smart paste box, upload, "Find for me". Material is found automatically from the goal.
3. **Building**: one plain-language progress view ("Reading → Planning lessons → Done"), plus Cancel and Retry.
4. **Review**: opens automatically. Edits happen inline or through chat.
5. **Launch**: the primary button is "Start learning" (private release, then `/play`); "Publish publicly" is the secondary option. Errors show inline with Retry, and the receipt is real.

Rules:
- Every screen has one enabled primary action, or a sentence saying why it is disabled.
- Switching between chat and workspace is a layout change only; it never changes journey state.

## Baseline (before changes)
- tsc: 50 errors, none in cohort code. A stale Prisma client accounts for most; fix with `npx prisma generate`.
- vitest: 1 failure, `intake/route.test.ts`: the size-limit test and the route disagree. The `release/route.test.ts` suite fails to load because `server-only` is not mocked.
- Running locally needs `.env`, Postgres + Mongo, and `INTERACTION_COHORT_V2_ENABLED=1`. None of these are present.

## Work packages (disjoint file ownership, run in parallel)

### WP1 Backend job and dispatch reliability
Owns: `src/server/domain/cohort-builder/text-jobs.ts`, `text-job-status.ts`, `text-job-tick.ts`, `text-job-scheduler.ts`, `text-action-jobs.ts`, `src/server/interaction-dispatch.runtime.ts`, `src/server/interaction.step.ts`, `interaction.workflow.ts`, `src/server/infrastructure/db/postgres/repositories/interaction.repo.ts`, `src/app/api/cohort-builder/**` route files (intake, pdf, sources, release, activity), `src/app/(creation)/quest/build/[workspaceId]/page.tsx`, `src/server/domain/cohort-builder/release-service.ts`, `source-adapters.ts`, `next.config.ts`.
- **P0 attempt cap mismatch:** a transient failure double-increments `attempts`, and claim requires `< 3`, so the job stays queued forever. Use one cap and stop double counting. When the cap is reached, mark the job failed and project its status.
- **Expired-lease sweep:** must project workspace status.
- **Transient error codes:** widen the transient set (`TRANSCRIPT_*`, `*_DEADLINE`, `PROVIDER_FAILURE`), use longer backoff, and treat `STALE_*` as stale.
- **Interaction runs:** reclaim them only a bounded number of times, using the existing columns if possible.
- **Archived workspaces:** exclude them from the pending check and from claims.
- **Cancelling one source:** must not cancel the whole workspace. Exclude it from the plan and from the done check.
- **Dispatch in `after()`:** run only assistant runs, bounded by time. Start the durable workflow whenever the driver is durable.
- **Intake and POST routes:** catch and log dispatch errors after the commit. Never turn a success into a 503.
- **Build page:** move the dispatch into `after()`, so it does not block render.
- **Release double-submit:** return the existing receipt instead of a 409. Map errors by code, not by `message.includes`.
- **PDF route:** return 400 for a bad label, validate the UUID, and dispatch after the 202.
- **Sources route:** use the `PDF_SOURCE_BYTES` constant.
- **Web worker tracing:** add it in `next.config`.
- **Tests:** fix the intake size-limit test and the `server-only` mock in the release test.

### WP2 Chat runtime and AI behaviour
Owns: `packages/interaction-builder/src/**` (runner, adapters, sse, handlers, client/store), and the server chat `context.ts`, `tools.ts`, `interactionModel.ts`.
- **P0 history slice:** `runner.ts:126` uses `slice(0,20)`, which keeps the oldest messages. Change it to the newest 20 and add a test.
- **Tool errors:** return them to the model as structured results. Abort only on cancel or lease loss. Always persist a plain-language reply.
- **`STALE_WORKSPACE` inside a tool commit:** reload and retry once.
- **Stuck messages:** admit messages left pending too long, and stop swallowing admission errors silently.
- **`sendMessage`:** surface a failure, and return the message so the UI can render it optimistically.
- **SSE normal close:** reopen from the cursor with no snapshot, and keep older messages when merging.
- **Prompt:**
  - Act decisively: given any topic, draft 6 to 10 lessons, a title, and outcomes, then ask at most one question.
  - Reply in the user's language and adapt to the audience.
  - List only the tools actually offered.
- **Tools:**
  - Allow `draft_curriculum` in chat, and have it open review.
  - Never expose `commit_release` to the model.
  - Without a stage, fall back to a safe read-only set.
  - Cap drafts at about 12 lessons and about 200-character objectives.
- **Output limit:** about 3000 tokens for drafting turns.

### WP3 Start and intake experience
Owns: `CohortIntakeScreen.tsx/.module.css`, `intake-draft.ts`, `source-attachment-action.ts`, `ExternalSources.tsx`, `src/client/components/global/LearningPromptBar/**`, `src/client/lib/sourceExtractors/**`, `useComposerAttachments`, `src/shared/cohort-builder/intake.ts`, `src/app/(creation)/quest/start/page.tsx`, `getCreationOwner.ts`.
- **Error and disabled states:** show them in every layout, including plan mode.
- **Stale drafts:** clear the draft and `undone:landing-query` after a successful create, so a new start does not reopen the old workspace.
- **Owner-id mismatch:** fix the cause of `SESSION_CHANGED`, and do not delete a draft whose owner does not match.
- **Storage-full draft fallback:** keep the prompt and URL sources, and tell the user to re-attach files.
- **Error messages:** one code-to-message map in plain language. No raw codes, no Zod JSON.
- **Inline alert:** add one under the bar, and clear errors per item.
- **Failed attachments:** skip them with a note instead of blocking Begin.
- **Intake screen requests:** add a timeout and safe JSON parsing. Non-retryable codes offer "Edit" instead of Retry.
- **Keyboard:** Enter submits; Shift+Enter inserts a newline.
- **Sign-in:** return the user to `/quest/start`. A DB failure returns 503, not 401.
- **Paste text:** add a "Paste text" source.
- **Size limits:** one shared constant, with plain copy.
- **Flag off:** show the disabled state in the bar, with a "Browse cohorts" option.
- **Remove:**
  - the fake chat bubble, the hard-coded "Y" avatar, and the pane tabs on the empty state;
  - jargon;
  - the deep-tech-only templates; add everyday ones as well.
- **Rate-limit POST intake** with the existing `rateLimiterService`.

### WP4a Workspace: sources and building views
Owns: `stages/IntakeStageView.tsx`, `MaterialStageView.tsx`, `DiscoveryStageView.tsx`, `UnderstandingStageView.tsx`, `ChunkingStageView.tsx`, `AnalysisStageView.tsx`, `AssemblyStageView.tsx`, `ProcessingChecklist.tsx`, `ProcessingFailures.tsx`, `src/shared/cohort-builder/creation-view.ts`.
- **PDFs read as text:** route them through the PDF extraction path.
- **One Sources view:** Material and Discovery share it (smart paste, upload, find). Make it explicit when playlists or unembeddable videos are skipped.
- **Discovery search:** editing it must not wipe the intent. Keep it as a local query until the user submits.
- **One "Building your cohort" view:** all four processing stage files render it, with one checklist, the concepts found so far, Cancel, and Retry.
- **Jargon:** use plain labels (chunk, analysis, assembly, scores, and parser versions are hidden).
- **Disabled "Next" buttons:** always explain why.
- **Drafts:** stop them from pinning the effective stage (`deriveEffectiveStage`).

### WP4b Workspace: navigation, review, launch
Owns: `CohortWorkspacePane.tsx`, `CohortInteractionScreen.tsx`, `BuilderDialog.tsx`, `CohortBuilder.module.css`, `stages/ReadyStageView.tsx`, `CurriculumStageView.tsx`, `PublicationStageView.tsx`, `RecommendationsStageView.tsx`, `StartingPoint*`, `components/ReleasePanel.tsx`, `src/shared/cohort-builder/contracts.ts`, `stage-selectors.ts`.
- **"Return to chat":** make it a layout change only. Add a persistent "Resume review / Launch" call to action.
- **Ready screen:** primary "Start learning" (private release, then `/play`); secondary "Polish & publish". Remove the duplicate private choice.
- **ReleasePanel:**
  - Show errors inline with Retry.
  - Get the receipt from a server snapshot refresh.
  - Hide the cohort ID and content hash.
- **PublicationStageView:** use the real receipt, and offer Play and Share.
- **Stepper:** show plain labels only, with tooltips on locked steps. Remove the duplicate "Rev" sr-only text.
- **Modals:** use `BuilderDialog` for every modal (focus trap, Escape).
- **Lessons:** objectives become editable, numbering continues across seasons, aria-labels are unique, and duplicate controls are removed.
- **Publish button:** disable it while a rebuild is needed, and say why.
- **Mobile:** after a turn, default to the pane that holds the latest reply.
- **Dead code:** remove the dead pending branch in Recommendations and the redundant back-arrow round trip.

### WP5 ChatPane UI
Owns: `ChatPane.tsx`, `useAssistantActivity.ts`, `chat-suggestions.ts`, `chat-progress-variations.ts`, `transport.ts`.
- **Failed turn:** keep an assistant bubble in the transcript ("I couldn't finish that. Retry").
- **Stalled pending:** after about 30 seconds, show the message as stalled with a Retry button.
- **`sendMessage` false:** show the error. Render the user's message optimistically.
- **Implicit stage action:** await it before sending, or drop the client regex.
- **Progress:** replace the fake timed checklist with one honest status line.
- **Suggestions:**
  - Contextual, with no duplicates of stage buttons, no jargon, no developer-only copy.
  - No one-tap destructive "Cancel processing".
  - No "Ask about my time first".
- **Rebase:** remove the duplicate in `transport.ts`; the store owns it.
- **Attachment-only send:** the fallback text must not be shown as if the user wrote it.

### WP6 Dead and duplicate code removal
Reachability was traced by `scratchpad/reach.js`.

**WP6a (now).** Owns `next.config.ts`, `middleware.ts`, `routeThemeConfig.ts`, `src/app/layout.tsx`, and the deleted paths.
- **Delete:**
  - `dashboard/createCohort/` (0 of 46 files reachable) and its tests
  - `mobile/screens/CreateCohort/`
  - `/api/cohort/publish`, `/api/curriculum/generate`, `/api/import/notion`, `/api/import/github` (only dead services call them), plus their tests
- **Routes:** `/create-cohort`, `/quest/new`, and `/quest/draft/*` become `redirects()` entries in `next.config`. Delete their page files and the leftover theme and middleware entries for `/create-cohort`.
- **Worker tracing:** add the web-extraction worker (`source-web.worker.mjs`) to `outputFileTracingIncludes` (WP1 hands this over).

**WP6b (after WP4).**
- Move the live `cohortCreation` components into `cohortBuilder/components/`: InkUnderline, BuildingArt, PublicationSuccess, Recommendation*, StartingPoint*, YoutubeThumbnail, and the CSS modules they use.
- Then delete the remaining `cohortCreation` folder, the `/api/cohort-creation/**` routes, the `/quest/connections/return` route, and the draft-only modules in the server `cohort-creation` folder, along with `creation-worker`, `creation.step`, and `creation.workflow`.
- Keep `materials/*`, `discovery*`, `generated-guide`, `recommendation.service`, `ai.contracts`, and `youtube`.

Live redundancy found by the entry-point audit, assigned to existing packages:
- **WP3:**
  - Make `submitIntake()` the single submit path.
  - Store the intent under one storage key.
  - Use the prompt bar on mobile home.
  - Use "cohort" in user-facing copy.
- **WP4b:** give `RecommendationPending` plain `{query,onCancel}` props.
- **WP5:** chips must not duplicate stage buttons.
- **Delete** `/api/cohort/publish` (unauthenticated-in-spirit legacy public publish path) along with `publishService`, `CohortService.publishCohort` if it is unused elsewhere, and the `dashboard/createCohort` wizard.
- **Retire** `src/client/screens/cohortCreation` and the `/api/cohort-creation/**` pipeline. First move the shared materials code (`web-fetch`, `generated-guide`, `material-observation`) into a shared module.

## Verification
- `npx prisma generate`
- `npx tsc --noEmit --incremental false`
- Focused vitest on every touched area, plus the processing check list in `MEMORY/cohort-builder-processing.md`.
- A browser walkthrough needs a local `.env` and databases. That is not available yet; ask the user.
