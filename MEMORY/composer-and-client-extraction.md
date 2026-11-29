# Composer & Client-Device Source Extraction Architecture

## Authoritative Contracts & Modules

- `src/shared/cohort-builder/hash.ts`: Pure isomorphic SHA-256 implementation producing identical hexadecimal output to Node's `crypto.createHash('sha256')`. Zero dependencies, synchronous, WebWorker/browser/serverless safe.
- `src/shared/cohort-builder/source-kind.ts`: Canonical `detectSourceKind(urlOrText)` mapping inputs to `'youtube' | 'github' | 'notion' | 'pdf' | 'web'`.
- `src/shared/cohort-builder/client-pipeline.ts`: Authoritative deterministic pure pipeline: `MAX_UNIT_BYTES`, `MIN_VIDEO_CHUNK_MS`, `byteLengthUtf8`, `sourceFingerprint`, `splitSource`, `validateCoverage`, `validateChunk`, `buildGeneratedLessons`, `validateGeneratedLessonCoverage`, and `runDeterministicPipeline`. Re-exported by server domain text pipeline.
- `src/client/lib/sourceExtractors/`:
  - `pdfClientExtractor.ts`: Page 1 thumbnail rendered to `<canvas>`, text extracted with character spans via bundled worker `pdfjs-dist/build/pdf.worker.min.mjs`. Scanned/empty PDFs raise an honest error rather than fabricating text.
  - `youtubeClientExtractor.ts`: Fetches `/api/import/youtube/transcript?videoId=...` for real captions grouped into ~90s windows. Falls back to factual metadata and chapters (`estimatedIntervals: true`, honest limitation note).
  - `githubClientExtractor.ts`: Fetches up to 25 repository files via GitHub REST API with `pLimit(6)` concurrency.
  - `webClientExtractor.ts`: Server proxies HTML with `<script>`, `<style>`, `<noscript>`, `<svg>` stripped; client native `DOMParser` extracts clean article text.
- `src/client/components/global/Composer/`:
  - `useComposerAttachments.ts`: Attachment state manager with URL deduplication, playlist fan-out (up to 100 videos using returned batch metadata), and a 3MB UTF-8 total text budget (`MAX_TOTAL_TEXT_BYTES`).
  - `LinkRows.tsx`: Multi-row link input; bare URL field rendered with `data-bare-input`.
  - `AttachmentTray.tsx`: File cards displaying Page 1 PDF previews, extracting spinners, and remove buttons without retaining raw `File` byte buffers in state.
  - `SourceIcon.tsx`: Lean vector brand icon primitive.
- `src/client/components/global/LearningPromptBar/`:
  - `LearningPromptBar.tsx`: Mount-only post-hydration restore, lazy intake-status fetch (first interaction, not mount), Add link / Upload / Paste text / Ideas pills, Enter submits (Shift+Enter newline), inline `role=alert` errors, failed attachments skipped with a note (never block Begin), paused-state notice with Browse cohorts. Also used on mobile home.
- `src/client/screens/cohortBuilder/`:
  - `CohortInteractionScreen.tsx`: Single persistent component tree using `data-layout="centered" | "split"`. Keeps `<ChatPane />` mounted during `chat` ↔ `recommendations` transitions, preserving user drafts and scroll state.
  - `ChatPane.tsx`: AI chat pane styled via parent `data-layout` without `!important`.

## Critical Invariants

1. **Client-Device Execution First**: Extraction of user files (PDF, web DOM, GitHub files) executes on the user's browser, preventing CPU-intensive processing or binary uploads in Vercel Serverless Lambdas.
2. **Payload Size Boundaries**: All intake limits live in `INTAKE_LIMITS` (`src/shared/cohort-builder/intake.ts`): 4,000-char prompt, 3 MB total text, 3 MB text file, 25 MB PDF (read on device), 2 MB direct PDF upload, 3.5 MB server body. Files are size-checked before extraction. `saveIntakeDraft` on `QuotaExceededError` keeps prompt + link sources (text emptied, `input` kept) and records dropped file/text labels (`dropped`) so the bar asks to re-attach them.
3. **Draft & Submit Lifecycle**: One storage key, `undone:cohort-intake` (sessionStorage). Legacy `undone:landing-query` / `sidequest_prompt_*` keys are read once (`readLegacyPrompt`) and removed. `submitIntake()` in `intake-draft.ts` is the only POST path (landing/home bar, `/quest/start`); it marks the draft `submitted`, uses a 25s client timeout, safe-parses non-JSON bodies, and clears the draft on success. requestId is derived from content (`draftForContent`). `/quest/start` auto-submits only `submitted` drafts. Owner id comes from GET `/api/cohort-builder/intake` (DB owner via `getCreationOwner`, may differ from `session.user.id`); owner mismatch hides a draft but never deletes it. Error copy: `describeIntakeError(code)` (plain text + `retryable`). `resolveCreationOwner()` distinguishes `signed_out` from `unavailable` (DB failure); `getCreationOwner()` keeps the null-returning contract. POST intake is rate limited (12 / 10 min per owner, fails open).
4. **Tool Parity & Context Excerpt Budget**: `ALWAYS_TOOLS` (`start_search`, `set_intent`) are exposed in all active interactive journey stages. Prompt excerpt budget is stage-aware: 2,000 chars per source during early exploration/materials; 240 chars once lessons and chunks are generated.
