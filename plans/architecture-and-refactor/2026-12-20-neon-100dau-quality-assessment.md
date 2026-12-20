# Quality Assessment — Neon 100-DAU Budget Implementation

## 1. Verdict and Assessed Scope

- **Scope:** Implementation of [2026-12-20-neon-100dau-handoff.md](file:///D:/ThisPC/Documents/SideQuestHQ/undone-site/.tmp/wt-bean/plans/architecture-and-refactor/2026-12-20-neon-100dau-handoff.md) (steps S1–S6 plus the three feed route test mock updates) and its connected callers, dependencies, and tests inside worktree `D:\ThisPC\Documents\SideQuestHQ\undone-site\.tmp\wt-bean`.
- **Revision / Baseline:** Branch `feat/creation-bean-redesign` at commit `76e1301e` (`Node v24.14.1`, `Vitest v4.1.11`).
- **Working-tree state:**
  - In-scope modified files (10): `src/modules/feed-home/server/feed/feedCatalog.ts`, `src/modules/feed-home/server/feed/__tests__/feedCatalog.test.ts`, `src/app/api/feed/__tests__/route.test.ts`, `src/app/api/feed/__tests__/route.integration.test.ts`, `src/app/api/feed/__tests__/route.pagination.test.ts`, `scripts/dev.mjs`, `src/modules/messaging/client/message/hooks/useMessage.ts`, `src/modules/studyroom/client/studyroom/hooks/useRoomRoster.ts`, `MEMORY/04_API_CACHING_AND_PERF.md`, `MEMORY/06_STATUS_AND_CHANGELOG.md`.
  - In-scope untracked files: `plans/architecture-and-refactor/2026-12-20-neon-100dau-handoff.md` (handoff guide) and this assessment.
  - Excluded unrelated uncommitted edit: `packages/interaction-builder`.
- **Standards used:** Handoff requirements R1–R5, repository rules in [AGENTS.md](file:///D:/ThisPC/Documents/SideQuestHQ/undone-site/.tmp/wt-bean/AGENTS.md) and [00_INDEX_AND_RULES.md](file:///D:/ThisPC/Documents/SideQuestHQ/undone-site/.tmp/wt-bean/MEMORY/00_INDEX_AND_RULES.md), and correctness, memory-safety, and browser-visibility standards.
- **Verdict:** **Acceptance: Undetermined (partially verified).**
  - **R1, R2, R5:** Verified by mocked unit/integration tests and TypeScript typechecking (`tsc --noEmit --incremental false` exit 0).
  - **R3, R4:** Verified statically only; live `npm run dev` (V4) and manual browser verification on `/messages` (V5) were not executed.
  - **Findings summary:** **0 critical**, **0 high**, **4 medium**, **3 low** substantiated findings.
- **Coverage limits:**
  - No live `npm run dev` run against Neon or local Docker Postgres (V4 runtime).
  - No live browser/DevTools Network inspection on `/messages` or `/studyroom` (V5).
  - No live Neon console egress measurement or production-scale serverless heap profiling of `catalogCache`.

---

## 2. Requirement and Component Coverage

### Requirement Inventory

| ID | Observable Success Condition | Steps | Disposition | Evidence / Check IDs | Findings |
|---|---|---|---|---|---|
| **R1** | Repeated `/api/feed` calls for the same user/cohort/lesson with unchanged lessons run only `prisma.lesson.aggregate` (no `findMany` of `chunks`) for up to 5 min | S1, S2 | **Verified (unit/mock)** | C1 (V1), C2 (V2), static inspection of `feedCatalog.ts` | F-01, F-03 |
| **R2** | Lesson edit, publish/unpublish, or access change moving count or latest `updatedAt` returns fresh data on next request | S1, S2 | **Verified (unit/mock)** | C1 (V1), `prisma/schema.prisma:569` (`@updatedAt`) | F-07 |
| **R3** | `npm run dev` against Neon skips `interaction-worker.ts` unless `INTERACTION_WORKER=1`; against local DB it starts as before | S3 | **Unverified (static only)** | C4 (`node --check`), static inspection of `scripts/dev.mjs` | F-03, F-06 |
| **R4** | Conversation-list and roster polls make no request while tab is hidden; returning to the tab refreshes them | S4, S5 | **Unverified (static only)** | C3 (V3 existing suite), static inspection of `useMessage.ts`, `useRoomRoster.ts` | F-02, F-03 |
| **R5** | Existing feed, messaging, and studyroom tests and `tsc` pass | all | **Verified** | C2 (V2: 15 files/99 tests), C3 (V3: 81 files/785 passed, 1 skipped), C4 (`tsc` exit 0) | — |

### Component Coverage

| Component / File | Role & Callers | Review Performed | Disposition | Findings |
|---|---|---|---|---|
| `src/modules/feed-home/server/feed/feedCatalog.ts` | `loadAuthorizedFeedCatalog` (called by `src/app/api/feed/route.ts:69`), `resetFeedCatalogCache` | Source + caller + `feedEngine.ts` mutation check + V1/V2 | **Finding** | F-01, F-07 |
| `src/app/api/feed/route.ts` | Calls `loadAuthorizedFeedCatalog`; reads `chunks`, `rejected`, `vectorCacheKey` | Source + `chunks.(push\|splice\|sort)` check + V2 | **Verified** | — |
| `src/modules/feed-home/shared/feed/feedEngine.ts` | Consumes `chunks` from `route.ts`; verified non-mutating on `allChunks` | Source + `chunks.(push\|splice\|sort)` check | **Verified** | — |
| `src/modules/feed-home/server/feed/__tests__/feedCatalog.test.ts` | Unit tests for catalog paging & cache | Source + V1 (`7/7` pass) | **Finding** | F-03 |
| `src/app/api/feed/__tests__/route.test.ts`, `route.integration.test.ts`, `route.pagination.test.ts` | Feed route tests; updated with `lessonAggregate` mock + `resetFeedCatalogCache()` | Source + V2 (`99/99` pass) | **Verified** | — |
| `src/server/infrastructure/cache/feedServerCache.ts` & `boundedMemoryCache.ts` | `getFeedVectorsCache` (used by `route.ts:169,183`); orphaned `getFeedCatalogCache` / `invalidateFeedCatalogCache` | Source + repo-wide caller search | **Finding** | F-04 |
| `src/app/api/cohort/invitations/accept/route.ts` | Calls `invalidateFeedCatalogCache(userId)` on line 41 (no-op against `feedCatalog.ts`) | Source + caller search | **Finding** | F-04 |
| `prisma/schema.prisma` (`model Lesson`, lines 554–578) | Confirms `updatedAt DateTime @updatedAt` (line 569) and indexes | Source | **Verified** | — |
| `scripts/dev.mjs`, `scripts/register-root-environment.mjs`, `scripts/root-environment.mjs` | Dev launcher, env loading, `interaction-worker.ts` spawning & shutdown | Source + `node --check` (V4 syntax) | **Finding** | F-03, F-06 |
| `src/server/interaction-worker.ts`, `src/server/interaction-dispatch.runtime.ts` | Confirms polling worker is dev-only and production uses `after()` + durable workflow | Source | **Verified** | — |
| `src/modules/messaging/client/message/hooks/useMessage.ts` & `__tests__/useMessage.test.ts` | Conversation-list 3.5 s poll (S4) & message 2.5 s poll | Source + V3 | **Finding** | F-02, F-03 |
| `src/modules/studyroom/client/studyroom/hooks/useRoomRoster.ts` | Roster poll (S5); `useRoomLifecycle.ts` & `useRoomOrchestration.ts` lease timers verified untouched | Source + `setInterval` scan + V3 | **Finding** | F-02, F-03 |
| `MEMORY/04_API_CACHING_AND_PERF.md` & `MEMORY/06_STATUS_AND_CHANGELOG.md` | Project memory docs (S6) | Source + `00_INDEX_AND_RULES.md` hygiene check | **Finding** | F-05 |

### Six-Category Accounting

| Category | Disposition | Findings |
|---|---|---|
| **A. Pending or half-finished implementation** | Substantiated gap (missing automated tests for S1/S3/S4/S5 edge cases; live V4/V5 unrun) | F-03 |
| **B. Symptom-only fixes and unresolved root causes** | Substantiated gaps (`focus`-only refresh misses tab-switch without focus change; count+max fingerprint collision; orphaned invalidation) | F-02, F-04, F-07 |
| **C. Existing defects, breakage, and regressions** | Substantiated risks (unbounded payload heap footprint & stale-key retention in `catalogCache`; `dev.mjs` misleading log & `??` env fallback) | F-01, F-02, F-06, F-07 |
| **D. Quality-standard gaps** | Substantiated gaps (`MEMORY/04` internal contradiction, `MEMORY/06` 41-line changelog vs 30-line cap, missing tests) | F-01, F-03, F-05, F-06 |
| **E. Dead code and unused artifacts** | Substantiated dead cache (`getFeedCatalogCache` / `invalidateFeedCatalogCache` in `feedServerCache.ts`) | F-04 |
| **F. Duplication and overengineering** | Substantiated duplication (`feedCatalog.ts` hand-rolled Map cache vs existing `BoundedMemoryCache` in `feedServerCache.ts`) | F-01, F-04 |

---

## 3. Prioritized Findings

### F-01 — Hand-rolled `catalogCache` risks high heap usage, retains superseded keys, and uses FIFO instead of LRU
- **Categories:** C (Defect/Risk), D (Quality-standard gap), F (Duplication)
- **Severity:** **Medium** — Bounded at 200 entries, so not an unbounded leak, but each cached `FeedCatalogResult` holds the full `chunks` JSON (estimated 2–4 MB in the handoff doc, up to 400–800 MB per warm serverless instance) and superseded fingerprint keys remain pinned for up to 5 minutes.
- **Requirement / Standard:** R1; `MEMORY/04_API_CACHING_AND_PERF.md` (existing `BoundedMemoryCache` pattern).
- **Location:** `src/modules/feed-home/server/feed/feedCatalog.ts:11-18`, `91-107`, `143-157`.
- **Trigger / Preconditions:** Warm server instance serving multiple users/cohorts or repeated lesson edits within 5 minutes.
- **Expected vs Actual:** Expected: reuse `BoundedMemoryCache` (LRU, expired-entry cleanup) and key by scope (`userId|cohortId|lessonId`) with `{ fingerprint, result }` so an updated lesson replaces the prior entry immediately. Actual: hand-rolled `Map` keys on `userId|cohortId|lessonId|count|maxUpdatedAt`, so every lesson edit leaves the old 2–4 MB entry in memory until 200-entry FIFO eviction, and cache-hit reads do not refresh insertion order.
- **Evidence & Check IDs:** Static inspection of `feedCatalog.ts:98-107, 151-156` vs `src/server/infrastructure/cache/boundedMemoryCache.ts:16-45`.
- **Root Cause:** Re-implemented a custom `Map` cache inline instead of using `BoundedMemoryCache` and separating the scope key from the fingerprint value.
- **Attribution:** Introduced (S1).
- **Correction & Verification:** Store `{ fingerprint, result }` in a `BoundedMemoryCache` keyed only by `userId|cohortId|lessonId` (with a smaller cap such as 50–100 entries for large catalogs). Verify with `feedCatalog.test.ts` (cache hit, replacement on fingerprint change, TTL expiry, and cap eviction).

### F-02 — Conversation-list and roster polls lack `visibilitychange` refresh handlers (rely only on `window.focus`)
- **Categories:** B (Symptom-only / incomplete boundary), C (Regressions/Stale UI)
- **Severity:** **Medium** — Users switching tabs or restoring a minimized browser window without a `focus` event (or in browsers/OS configurations where `visibilitychange` fires without `focus`) can see stale conversation lists or room rosters until the next interval tick (up to 120 s when subscribed in studyroom).
- **Requirement / Standard:** R4 ("returning to the tab refreshes them").
- **Location:** `src/modules/messaging/client/message/hooks/useMessage.ts:237-247` and `src/modules/studyroom/client/studyroom/hooks/useRoomRoster.ts:88-96`.
- **Trigger / Preconditions:** Tab becomes `visible` via `visibilitychange` without firing `window.focus` (or immediately after returning before the next 3.5 s / 120 s interval).
- **Expected vs Actual:** Expected: `document.addEventListener('visibilitychange', ...)` triggers refresh when `document.visibilityState === 'visible'` (matching the active message poll in `useMessage.ts:392-402`). Actual: only `window.addEventListener('focus', onFocus)` is registered on those two `useEffect`s.
- **Evidence & Check IDs:** `Select-String` on `useMessage.ts:237-247` vs `392-402`, and `useRoomRoster.ts:88-96`.
- **Root Cause:** S4 and S5 added `document.visibilityState !== 'visible'` guards inside `setInterval` without adding a corresponding `visibilitychange` listener.
- **Attribution:** Pre-existing (`focus`-only listener) amplified by S4/S5 pausing background ticks.
- **Correction & Verification:** Add `visibilitychange` listener calling `refreshConversations()` / `void fetchRoster()` when `document.visibilityState === 'visible'` (and clean it up in `return () => ...`). Verify with jsdom unit tests and V5 browser check.

### F-03 — Automated test coverage gaps for new S1, S3, S4, and S5 behaviors
- **Categories:** A (Half-finished verification), D (Quality-standard gap)
- **Severity:** **Medium** — Core cache-hit/invalidation is tested, but TTL expiry, max-entry eviction, `!rejected.length` non-caching, `scripts/dev.mjs` Neon gating, and hidden-tab poll pausing have zero automated tests.
- **Requirement / Standard:** R1, R3, R4.
- **Location:**
  - `src/modules/feed-home/server/feed/__tests__/feedCatalog.test.ts:29-49` (no TTL, eviction, or `rejected.length > 0` cache-skip tests)
  - `scripts/dev.mjs` (no test for `hostedDb` / `INTERACTION_WORKER` gating)
  - `src/modules/messaging/client/message/hooks/__tests__/useMessage.test.ts` (no test for `document.visibilityState === 'hidden'` pausing `fetchConversations`)
  - `src/modules/studyroom/client/studyroom/hooks/` (no `useRoomRoster` test file)
- **Trigger / Preconditions:** Regression in TTL math, `rejected` caching (causing sticky 503s), `dev.mjs` regex, or `visibilityState` guard.
- **Expected vs Actual:** Expected: unit tests covering each new branch. Actual: only basic hit/user-key/fingerprint-change is tested in `feedCatalog.test.ts`.
- **Evidence & Check IDs:** C1 (V1), C3 (V3), file search for `useMessage|useRoomRoster` tests.
- **Root Cause:** Handoff S2 only specified one cache test; S3–S5 had no automated test steps.
- **Attribution:** Introduced (S2–S5).
- **Correction & Verification:** Add unit tests for `rejected.length > 0` non-caching, TTL expiry (`vi.useFakeTimers()`), and `visibilityState === 'hidden'` poll skipping in `useMessage.test.ts` and a new `useRoomRoster.test.tsx`.

### F-04 — Orphaned `getFeedCatalogCache` / `invalidateFeedCatalogCache` in `feedServerCache.ts` and no-op call in `invitations/accept`
- **Categories:** E (Dead code), F (Duplication), B (Unwired invalidation)
- **Severity:** **Medium** — `accept/route.ts` calls `invalidateFeedCatalogCache(userId)` expecting the user's feed catalog cache to clear after accepting a cohort invitation, but it clears an unused `BoundedMemoryCache` while `feedCatalog.ts` uses its own private `catalogCache`.
- **Requirement / Standard:** R1, R2; codebase cleanliness.
- **Location:** `src/server/infrastructure/cache/feedServerCache.ts:3-6, 14, 18, 22-30, 42-49` and `src/app/api/cohort/invitations/accept/route.ts:7, 41`.
- **Trigger / Preconditions:** User accepts a cohort invitation (`POST /api/cohort/invitations/accept`). Note: in `feedCatalog.ts`, `authorizedWhere` includes `accessibleCohortWhere(userId)`, so `lesson.aggregate` will usually see a changed count/max `updatedAt` if the newly joined cohort has lessons; however, `invalidateFeedCatalogCache` itself is a dead no-op.
- **Expected vs Actual:** Expected: single catalog cache mechanism or dead cache helpers removed. Actual: `getFeedCatalogCache` has zero callers outside `feedServerCache.ts`; `invalidateFeedCatalogCache` only clears that unused cache.
- **Evidence & Check IDs:** Repo-wide `Select-String` for `getFeedCatalogCache|invalidateFeedCatalogCache|FEED_CATALOG_TTL_MS|CachedFeedCatalogEntry`.
- **Root Cause:** Previous catalog cache was removed from read paths (per `MEMORY/04_API_CACHING_AND_PERF.md:16`) without removing its helper or `accept/route.ts` call, and S1 introduced a second inline `Map` instead of reusing/cleaning up `feedServerCache.ts`.
- **Attribution:** Pre-existing dead code surfaced by S1.
- **Correction & Verification:** Consolidate `feedCatalog.ts`'s cache into `feedServerCache.ts` (or remove the orphaned `getFeedCatalogCache` / `invalidateFeedCatalogCache` exports and `accept/route.ts:41` call) and verify with `tsc` + Vitest.

### F-05 — `MEMORY/04_API_CACHING_AND_PERF.md` contradicts itself and `MEMORY/06_STATUS_AND_CHANGELOG.md` exceeds the 30-line changelog cap
- **Categories:** D (Quality-standard gap)
- **Severity:** **Low** — Documentation inconsistency only; no runtime impact.
- **Requirement / Standard:** `MEMORY/00_INDEX_AND_RULES.md:36, 46` ("Current truth, not history"; "keep 30. On adding #31, move the oldest to `archive/CHANGELOG_ARCHIVE.md`").
- **Location:** `MEMORY/04_API_CACHING_AND_PERF.md:16` vs `35`; `MEMORY/06_STATUS_AND_CHANGELOG.md:14-56` (41 changelog lines).
- **Trigger / Preconditions:** Reading `MEMORY/04` line 16 ("Obsolete process-local aggregate home/feed catalog caches are removed from read paths") alongside line 35 (new `catalogCache`).
- **Expected vs Actual:** Line 16 should reflect the new fingerprint-backed cache; `MEMORY/06` should archive the oldest 11 entries to `MEMORY/archive/CHANGELOG_ARCHIVE.md`.
- **Evidence & Check IDs:** Direct read of `MEMORY/04_API_CACHING_AND_PERF.md` and `MEMORY/06_STATUS_AND_CHANGELOG.md`.
- **Root Cause:** S6 appended to the end of both files without updating line 16 or rotating `MEMORY/06`.
- **Attribution:** Introduced (`04` contradiction) / Pre-existing (`06` overflow, +1 line from S6).
- **Correction & Verification:** Update `MEMORY/04` line 16 and rotate oldest entries from `MEMORY/06` to `MEMORY/archive/CHANGELOG_ARCHIVE.md`.

### F-06 — `scripts/dev.mjs` logs misleading Neon message on `INTERACTION_WORKER=0` and uses `??` on `DATABASE_URL`
- **Categories:** C (Minor defect), D (Quality-standard gap)
- **Severity:** **Low** — Affects only local dev console output and edge cases where `DATABASE_URL=""` is exported in the shell.
- **Requirement / Standard:** R3, observability.
- **Location:** `scripts/dev.mjs:30-35, 44-45` (and line 5).
- **Trigger / Preconditions:** Running `INTERACTION_WORKER=0 npm run dev` with a local `.env` `DATABASE_URL` logs `"[interaction-worker] Not started: .env points at Neon..."` even though `.env` points to local Postgres. Also, if `process.env.DATABASE_URL` is `""`, `??` skips `parseEnv(envText).DATABASE_URL`. Finally, `register-root-environment.mjs` (line 5) already populates `process.env` from `.env`, making the extra `fs.readFileSync` + `parseEnv` redundant.
- **Expected vs Actual:** Accurate log message distinguishing `INTERACTION_WORKER=0` from Neon detection, and `||` fallback.
- **Evidence & Check IDs:** Direct read of `scripts/dev.mjs:5, 30-46` and `scripts/root-environment.mjs:11-32`.
- **Root Cause:** Single `else` branch assumed `!startWorker` always meant `hostedDb`.
- **Attribution:** Introduced (S3).
- **Correction & Verification:** Simplify `dbUrl` to `process.env.DATABASE_URL || parseEnv(envText).DATABASE_URL || ""` (or rely on `process.env.DATABASE_URL`), and branch the `else` log on `process.env.INTERACTION_WORKER === "0"` vs `hostedDb`.

### F-07 — `feedCatalog.ts` fingerprint (`_count._all` + `_max.updatedAt`) can collide on count-preserving swaps of older lessons
- **Categories:** B (Edge-case gap), C (Temporary stale read)
- **Severity:** **Low** — Self-heals within `CATALOG_CACHE_TTL_MS` (5 min) and requires simultaneous publish+unpublish (or access grant+revoke) of lessons with `updatedAt` older than the current `_max.updatedAt`.
- **Requirement / Standard:** R2 ("A lesson edit, publish or unpublish, or an access change... gives fresh data on the next request").
- **Location:** `src/modules/feed-home/server/feed/feedCatalog.ts:93-104`.
- **Trigger / Preconditions:** One published lesson is unpublished (or cohort access revoked) and another older lesson is published (or access granted) without exceeding the existing `MAX(updatedAt)` (for example, access change on `CohortMember` which does not touch `Lesson.updatedAt`, paired with a count-neutral change).
- **Expected vs Actual:** `_count._all` and `_max.updatedAt` remain identical, so `catalogCache` serves the prior `FeedCatalogResult` for up to 5 minutes.
- **Evidence & Check IDs:** Static inspection of `feedCatalog.ts:93-104` and `prisma/schema.prisma:569`.
- **Root Cause:** Aggregate `(count, max(updatedAt))` is a lossy summary of set membership when access rules (`CohortMember`) can change without mutating `Lesson.updatedAt`.
- **Attribution:** Introduced (S1, inherent trade-off of the aggregate fingerprint design).
- **Correction & Verification:** Acceptable if 5-minute staleness on access-only changes is within product tolerance; otherwise wire `invalidateFeedCatalogCache(userId)` on membership changes if consolidated per F-01/F-04.

---

## 4. Checks and Evidence

| Check ID | Command / Action | Directory | Result | Proves / Leaves Untested |
|---|---|---|---|---|
| **C1 (V1)** | `npx vitest run src/modules/feed-home/server/feed/__tests__/feedCatalog.test.ts` | `.tmp\wt-bean` | **Passed** (1 file, 7/7 tests, 15 ms) | Proves `feedCatalog.ts` pagination + basic hit/miss/invalidation with mocked Prisma. Leaves TTL, eviction, and `rejected` non-caching untested. |
| **C2 (V2)** | `npx vitest run src/modules/feed-home src/app/api/feed` | `.tmp\wt-bean` | **Passed** (15 files, 99/99 tests, 3.14 s) | Proves feed module + `/api/feed` route tests pass after adding `aggregate` mocks & cache resets to 3 route test files. |
| **C3 (V3a)** | `npx vitest run src/modules/messaging src/modules/studyroom` | `.tmp\wt-bean` | **Passed** (81 passed, 1 skipped `studyroom-postgres-hardening.test.ts`; 785/786 tests, 69.70 s) | Proves no regressions in existing messaging & studyroom suites. Does not test `visibilityState !== 'visible'` branches. |
| **C4 (V3b)** | `npx tsc --noEmit --incremental false` | `.tmp\wt-bean` | **Passed** (exit 0, no output, 21 s) | Proves full TypeScript type safety across `wt-bean` after all edits. |
| **C5 (V4a)** | `node --check scripts/dev.mjs` | `.tmp\wt-bean` | **Passed** (exit 0) | Proves JS syntax validity of `scripts/dev.mjs`. |
| **C6 (V4b)** | Live `npm run dev` against Neon & `local` DB profile | `.tmp\wt-bean` | **Not run** | Leaves R3 runtime worker skip/start behavior unverified. |
| **C7 (V5)** | Manual `/messages` DevTools Network tab-switch check | Browser | **Not run** | Leaves R4 runtime network silence and focus/visibility refresh unverified. |
| **C8** | `Select-String` for `chunks.(push\|splice\|sort)\(` on `route.ts`, `feedEngine.ts` | `.tmp\wt-bean` | **Passed** (0 mutations on catalog `chunks` array) | Proves shared cached `chunks` array is not mutated in-place by `route.ts` or `feedEngine.ts`. |
| **C9** | `Select-String` for `setInterval\(` across `src/modules` | `.tmp\wt-bean` | **Passed** | Confirmed `useRoomLifecycle.ts` & `useRoomOrchestration.ts` lease timers were not altered. |
| **C10** | `Select-String` for `getFeedCatalogCache\|invalidateFeedCatalogCache` | `.tmp\wt-bean` | **Passed** | Identified orphaned `feedServerCache.ts` catalog cache & `invitations/accept/route.ts` call (F-04). |

---

## 5. Unverified Risks and Blocked Investigation

1. **R3 Live Dev Worker Gating (V4b):** `npm run dev` was not executed against Neon or `npm run db -- use local`. Next concrete check: run `npm run dev` with `.env` on Neon, confirm `[interaction-worker] Not started...` appears, then stop with Ctrl+C; repeat with `INTERACTION_WORKER=1` and on `local`.
2. **R4 Browser Tab Visibility Behavior (V5):** No live browser test was run on `/messages` or `/studyroom`. Next concrete check: open `/messages` signed in with DevTools Network open, switch tabs for 20 s, verify zero `conversations` requests while hidden and immediate refresh on return.
3. **Production Neon Egress & `prisma.lesson.aggregate` Performance (R1):** Neither actual Neon transfer reduction nor `prisma.lesson.aggregate` query latency under production data volume was measured.
4. **Serverless Heap Footprint of `catalogCache` (R1 / F-01):** Memory usage of 200 cached `FeedCatalogResult` entries in a warm Vercel function was not profiled.

---

## 6. Correction Order and Completion Criteria

1. **Consolidate feed catalog cache (F-01 + F-04):** Move `catalogCache` in `feedCatalog.ts` onto `BoundedMemoryCache` in `feedServerCache.ts` keyed by `userId|cohortId|lessonId` storing `{ fingerprint, result }`, wire `invalidateFeedCatalogCache(userId)` to it (or remove the dead export and `invitations/accept/route.ts:41`), and tune `maxEntries` (e.g., 50–100) to bound heap usage. *Check:* `feedCatalog.test.ts` + `tsc`.
2. **Add `visibilitychange` refresh handlers (F-02):** Register `document.addEventListener('visibilitychange', ...)` alongside `focus` in `useMessage.ts:234-248` and `useRoomRoster.ts:75-104`. *Check:* Unit tests + V5.
3. **Fill automated test gaps (F-03):** Add tests for TTL expiry, eviction, and `rejected.length > 0` non-caching in `feedCatalog.test.ts`, plus `visibilityState === 'hidden'` tests in `useMessage.test.ts` and a new `useRoomRoster.test.tsx`. *Check:* `npx vitest run`.
4. **Clean up `MEMORY` docs (F-05):** Update `MEMORY/04_API_CACHING_AND_PERF.md:16` to match line 35, and archive the oldest 11 changelog lines in `MEMORY/06_STATUS_AND_CHANGELOG.md` to `MEMORY/archive/CHANGELOG_ARCHIVE.md`.
5. **Polish `scripts/dev.mjs` logging & env fallback (F-06):** Use `||` instead of `??` for `dbUrl` and separate the `INTERACTION_WORKER=0` log message from the Neon message. *Check:* `node --check scripts/dev.mjs` + V4b.
6. **Execute blocked runtime checks (V4b, V5):** Run live `npm run dev` smoke check and manual `/messages` browser check to move R3 and R4 from `Unverified (static only)` to `Verified`.
