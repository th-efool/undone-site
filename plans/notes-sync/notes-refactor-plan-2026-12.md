# /notes Refactor Plan — Reliability, GitHub Connection, Performance

Date: 2026-12-06 · Status: PROPOSED · Owner: notes-sync
Scope: `src/app/(dashboard)/notes`, `src/client/screens/dashboard/notes`, `src/client/personal-workspace`, `src/app/api/personal-workspace/github`, `src/server/infrastructure/github/personal-workspace`, `src/shared/personal-workspace`, `src/app/api/workspace/notes|canvas`, `packages/notes-board`.
Read first: `MEMORY/notes-local-first-sync.md`.

---

## 0. TL;DR

/notes fails for people because of three separate root problems.

1. **Too many sources of truth.** A note exists in memory, localStorage, IndexedDB, the legacy Mongo API and GitHub. On reload, the legacy Mongo copy can overwrite newer local data. Every keystroke writes the whole workspace to all of them.
2. **The sync engine is not safe across tabs and does not scale.** Each tab keeps its own in-memory copy and never re-reads IndexedDB. Each tab runs its own sync loop. Each publish sends the *entire* state and deletes any path that is missing from it. The result:
   - notes created in one tab can be deleted from GitHub by another tab;
   - every 20s every tab downloads the whole repository;
   - workspaces over 4 MiB can never sync.
3. **The GitHub connection has too many paths.** There are three connect paths (App OAuth, legacy OAuth, PAT), six credential fallbacks, and an "App-JWT mode" that can attach a user to *another user's* installation. Serial GitHub calls time out on serverless. Transient errors are shown as "0 repos" or "disconnected". The popup handoff is fragile.

The fix, in order:
- **Phase 0:** close the security holes and stop data loss.
- **Phase 1:** one GitHub connection flow.
- **Phase 2:** IndexedDB as the single source of truth, retire the Mongo hot path.
- **Phase 3:** delta-based sync with a single leader tab.
- **Phase 4:** UI performance and resilience.
- **Phase 5:** cleanup and docs.

Each phase ships on its own and is verified with focused Vitest suites plus `npx tsc --noEmit --incremental false`.

---

## 1. Current architecture (as found)

```
NotesPage (server) ─ Suspense(fallback=<Notes/>) ─ Notes (client)
  useNotes ── whole NotesStateEntity in one useState
     load(): IDB → if outbox empty → GET /api/workspace/notes (Mongo WINS)
     save(): 1s debounce → loop all records into IDB + localStorage + PATCH full state to Mongo
  useCanvasScene / useCanvasPersistence
     every onChange → sync localStorage backup (whole scene incl. base64 files) + IDB buffer
     1.5s debounce → IDB + outbox → POST /api/workspace/canvas (Mongo mirror)
  WorkspaceSyncControl → SyncCoordinator (per tab, 20s + focus + visibility + online)
     status → pull (FULL repo snapshot, 1 blob call per file) → publish (FULL state + mutations)
LocalWorkspace facade → PersonalWorkspaceRepository → PersonalWorkspaceDatabase
     (full in-memory Map per store, hydrated ONCE; IDB writes behind it; silent memory fallback)
GitHub BFF: app/install, app/callback, app/oauth/callback, oauth/authorize, oauth/callback,
     connect (PAT), disconnect, status, pull, publish; vault.ts resolves credentials via 6 fallbacks
```

---

## 2. Issue register

Severity: **C** = critical (security or data loss), **H** = high (frequent failures or major slowness), **M** = medium, **L** = low.
IDs are referenced by the phases below. Line numbers are from master at `ff4cbc6d`.

### 2.1 GitHub connection, auth and credentials (prefix `G`)

| ID | Sev | Where | Problem | Fix |
|---|---|---|---|---|
| G1 | C | `github/vault.ts:50-60` | `x-test-user-id` and `x-test-unauthorized` headers are honored in **production**. Anyone can impersonate any user id, and `resolveCredentials` then mints tokens for that user's repo. | Gate behind `NODE_ENV==='test'` (better: inject auth in tests via a mock, not headers). |
| G2 | C | `vault.ts:75-78` | The unsigned `undone_local_user_id` cookie is accepted as identity in production. `getUser()` errors are swallowed (`:67`), so the user id can silently change. The vault cookie key is derived from the user id, so decryption then fails and the connection "disappears". | Production uses the session only; log and fail on a `getUser` error; `local-user` only in dev. |
| G3 | C | `app/install/route.ts:67-134`, `app/callback/route.ts:117-124`, `app/flow.ts:506-523` | "App-JWT mode" (no client secret): lists **all** installations of the app and picks an "undone" repo or `installations[0]`. `app/callback` accepts any `installation_id` from the query without proof of ownership. Users get bound to strangers' repos; it only works for the first installer. | Delete App-JWT mode. Require `GITHUB_APP_CLIENT_SECRET`. Always verify ownership via `/user/installations` with the user token. |
| G4 | C | `oauth/callback/route.ts:253-275` | The `account.upsert` update branch ignores `userId`. A GitHub account linked to another Undone user gets its token overwritten. It also clobbers the NextAuth login token/scope. | Stop storing workspace tokens in `account`. Use `personal_workspace_github_connections` only. |
| G5 | H | `app/config.ts:295-341`, raw `fetch` in `tryCreateUserRepo`, `exchangeGitHubAppUserCode`, `vault.ts:261`, `oauth/callback:117,160,213` | 8s timeout × 3 retries (POSTs retried too); serial per-installation loops; many fetches have no timeout; forced IPv4. Vercel function timeouts are **the likely #1 cause of "fails often"**. | One `githubFetch` helper with `AbortSignal.timeout(5s)`; never retry non-idempotent POSTs; probe installations in parallel; `export const maxDuration = 30`. |
| G6 | H | `app/config.ts:387-428` `getInstallationRepos` | Any error (rate limit, 5xx, timeout, token mint failure) returns `[]`, so the user sees the "grant repository access" screen for a GitHub outage. Only the first 100 repos are read (no pagination). | Return `Result<Repo[], GitHubError>`; paginate; show "GitHub unavailable — retry". |
| G7 | H | `WorkspaceSyncControl.tsx:291-354`, `connect-github-modal.tsx:107-167` | Popup handoff relies on `postMessage` plus a `popup.closed` poll. The listener is removed about 1s after a close is seen; if the opener is severed, the success message is lost. The success HTML then redirects *the popup* to `/notes`, so the app opens inside the popup and the merge preflight never runs. Code is duplicated in both files. | Shared `useGitHubConnectPopup` hook: `BroadcastChannel('undone-gh-connect')` + `postMessage` + on-close `status` re-poll that always runs the post-connect handler. Success page = "You can close this window" + `window.close()`. |
| G8 | H | `WorkspaceSyncControl.tsx:313`, `app/install/route.ts:52` | When the popup is blocked, a full-page navigation happens. Errors render raw JSON (401/500) or a resolver page with no opener, and the user is stranded. | All BFF connect routes render an HTML page with "Back to notes" + a reason code. Full-page mode returns to `/notes?github=<result>`. |
| G9 | H | `oauth/*`, `connect/route.ts`, `oauth/config.ts:20-27`, `oauth/authorize:22-23` | Three connect flows (App OAuth, legacy OAuth, PAT). Env fallbacks mix the `GITHUB_CLIENT_ID`, `AUTH_GITHUB_ID` and `GITHUB_APP_*` pairs, giving `redirect_uri_mismatch` / `bad_verification_code`. A malformed private key silently drops users into the legacy flow. The routes can bounce users into each other's flow. | Single GitHub App user-to-server flow. Strict config loader (Zod) that fails loudly. `status` exposes a non-secret `configHealth`. |
| G10 | H | `vault.ts:163-190`, `status/route.ts:43-47` | When a token mint fails, the **expired** token is used, GitHub returns 401, and the UI shows "disconnected" and prompts a reconnect. A re-minted token is never written back to the cookie. | Mint failure → 503 `github_unavailable` (UI: "sync delayed"). Cache installation tokens server-side (DB or KV) keyed by installation, with a TTL. |
| G11 | H | `vault.ts:237-284` | Step 5 guesses the repo `${login}/undone-notes` from the NextAuth login token (often no `repo` scope), giving intermittent 404/403 and false "connected". | Delete. |
| G12 | H | `app/config.ts:159-184` `tryCreateUserRepo` | Auto-create needs Administration:write; under "selected repos" the new repo is not added to the installation; 422 is treated as success; it runs per installation including orgs. | Remove auto-create. Guide the user to create/select the repo in the GitHub install page; or create then `PUT /user/installations/{id}/repositories/{repo_id}`. |
| G13 | M | `app/flow.ts:447-453` | DB upsert errors (e.g. P2003 for `local-user`) are swallowed, so the connection is cookie-only and lost on another device. | Make the DB write required; fail the connect with a clear error. |
| G14 | M | `app/config.ts:12`, `flow.ts:648` | One state cookie per browser and a 10-minute TTL: a double click or two tabs gives `invalid_state`; the cookie expires while the user is choosing repos. | State keyed by nonce (`undone_gh_state_<nonce>`), 30-minute TTL, add PKCE (the MEMORY doc claims PKCE, but it is not implemented). |
| G15 | M | `app/callback/route.ts:57` | Setup-URL "redirect on update" visits (from GitHub settings) have no `state`, so they always error. | Without state: require a session, verify the installation via the user token, otherwise redirect to `/notes?github=reconnect`. |
| G16 | M | `app/config.ts:118-134,144-146` | Redirect URI built from `x-forwarded-host`; app slug `undone-notes` hard-coded, so preview/staging breaks. | `GITHUB_APP_SLUG` and `GITHUB_APP_REDIRECT_URI` env vars, required in production. |
| G17 | M | `crypto.ts:8-12` | Falls back to a literal dev secret in production; rotating `NEXTAUTH_SECRET` silently disconnects everyone. | Require `WORKSPACE_ENCRYPTION_SECRET` in production; support key versioning (`v1:` prefix) for rotation. |
| G18 | M | `vault.ts:351,377` `clearGitHubAppConnection` | Clears the token cache for **all** users; nulls NextAuth GitHub tokens; a DB failure gives 500 while the cookie may remain. | Scope invalidation to the installation; never touch `account`; clear the cookie first, then the DB. |
| G19 | M | `status/route.ts:35,60` | `manageUrl` is wrong for org installations. | Use `getManageInstallationUrl(installation)`. |
| G20 | M | `WorkspaceSyncControl.tsx:210-213` | Any preflight error auto-calls `disconnect`, so a transient pull failure wipes a fresh connection. | Never auto-disconnect; show a retry. |
| G21 | L | `vault.ts:12-18` | `Secure` cookie only when `NODE_ENV==='production'`; no `__Host-` prefix. | `secure: true` unless on localhost; `__Host-undone_gh_vault`. |
| G22 | L | `oauth/callback/route.ts:243` etc. | Raw GitHub JSON shown in user errors. | Map to the `GitHubConnectError` code enum with friendly copy. |
| G23 | L | `vault.ts` | Same `findUnique` up to 3× per request; `_isMockFunction` test branches in production code. | One read; tests mock the module. |

### 2.2 Sync engine and local storage (prefix `S`)

| ID | Sev | Where | Problem | Fix |
|---|---|---|---|---|
| S1 | C | `local/database.ts:328`, `local/facade.ts:315`, `publish/route.ts:268-290` | Each tab hydrates memory **once** and never re-reads IDB. Tab B publishes a full state that lacks tab A's notes, and publish deletes every `undone/*` path missing from the payload. **Notes are deleted from GitHub, then locally.** `TabLockCoordinator` exists but is unused. | Single leader tab (Web Locks); on `WORKSPACE_MUTATED` re-read changed keys from IDB; **publish deltas only** — deletions only from explicit delete mutations. |
| S2 | C | `database.ts:296-299,306,313-321,573-582` | Silent in-memory fallback: after an IDB error, `onversionchange`, an open failure or a hydration failure, writes go to memory only while the UI says "saved locally". A hydration failure starts the user empty, and the next sync can publish an empty workspace. | Remove the fallback. Throw a typed `LocalPersistenceError`; show a blocking banner with a recovery export; reopen after `versionchange`; never sync after a failed hydration. |
| S3 | H | `local/repository.ts:236` | `currentGeneration = 0` on every load, so `acknowledgeOutboxUpTo` can ack new mutations; tabs collide. | Persist a counter in the `metadata` store and increment it inside the write transaction. |
| S4 | H | `sync/coordinator.ts:520`, `pull/route.ts:80-190` | Every cycle (20s per tab, plus focus) pulls the **whole repo**: 3+N blob calls including base64 images, and the client re-hashes everything. Hits GitHub's 5k/h limit at about 100 notes. | `GET /pull?since=<sha>`: 304 when the head is unchanged; otherwise use the tree diff to return only changed entries; assets fetched lazily by hash. |
| S5 | H | `publish/route.ts:150-256` | One blob per record, one at a time, on every publish, even unchanged ones; no `maxDuration`, so serverless timeouts. | Client sends only changed records plus precomputed git blob SHAs; the server skips SHAs present in the base tree; limited-parallel blob creation (4); `maxDuration`. |
| S6 | H | `coordinator.ts:561-565` | The whole state (with base64 assets) in one body; over 4 MiB, sync is permanently stuck in error. | Separate `POST /assets` (deduplicated by sha256, ≤3 MiB each), then a small delta publish; batch if a delta exceeds 3 MiB. |
| S7 | M | `coordinator.ts:461-469,673` | Retry stops after 5 failures forever; the online event doesn't reset the counter; no jitter. | Capped exponential backoff with full jitter, never giving up (ceiling 60s); reset on online or focus. |
| S8 | M | `coordinator.ts:657-658` | A stale-head conflict pulls 2× per retry, no delay, so 4+ full pulls. | Retry uses the pull already fetched; 250–1000 ms jittered delay. |
| S9 | M | `coordinator.ts:431-440,694-698` | focus + visibility + interval + save all trigger; N tabs give N× traffic and ref races. | Leader-only coordinator; one debounced `requestSync(reason)`. |
| S10 | M | `coordinator.ts:157`, `repository.ts:1105-1120`, `facade.ts:754` | Conflicts are stored but `conflictCount` is never incremented and filtered by `needsUserAction`, so it is always 0 and invisible. | Show recovered conflicts in the badge plus a "Versions" panel (keep mine / take remote / duplicate). |
| S11 | M | `pull/route.ts:194`, `publish/route.ts:291`, `coordinator.ts:404`, `database.ts calculateObjectBytes` | Errors are swallowed (schedule parse → `[]`, deletion inspect → warn, outbox read, quota → 0). | Explicit typed failures. |
| S12 | M | `pull/route.ts:80`, `publish/route.ts:270` | Recursive tree `truncated` is never checked, so large repos are partial. | Check it, and walk `undone/` subtrees when truncated. |
| S13 | M | `database.ts:187,513-521` | Every transaction JSON-stringifies every value in every store for the quota check, so saves get O(workspace). | Running byte counter, or `navigator.storage.estimate()`; catch `QuotaExceededError` from IDB itself. |
| S14 | M | `serialization.ts:160-163`, coordinator/repository hashing | Pure-JS SHA-256 on the main thread for every record every cycle. | `crypto.subtle.digest` in a Web Worker; hash only changed records; cache hashes per `updatedAt`. |
| S15 | L | `server/.../client.ts:230-238` | No 429/403-secondary retry, `Retry-After` ignored, no fetch timeout. | Use the shared `githubFetch` (G5) with `Retry-After` handling. |
| S16 | L | `database.ts:283` | No `onblocked` handler, so a schema upgrade hangs the app when an old tab is open. | `onblocked` → "close other Undone tabs" prompt + timeout. |
| S17 | L | `coordinator.ts:524-531` | A lost publish response plus a new edit → the batch is re-published as full state (the S1 risk path). | Removed by S1 delta publish plus idempotent mutation IDs. |

### 2.3 UI and client data layer (prefix `U`)

| ID | Sev | Where | Problem | Fix |
|---|---|---|---|---|
| U1 | C | `repositories/notes.repository.ts:~88-112` | `load()` trusts Mongo whenever the outbox is empty, so stale Mongo overwrites newer IDB data and is re-saved as a "new" local edit. | IDB authoritative; Mongo used only by the one-time migration preflight (it already exists). |
| U2 | H | `hooks/useNotes.ts:75-91`, `notes.repository.ts save/syncWithLocalWorkspace` | Every change: full-state `JSON.stringify` fingerprint, N-record IDB compare loop, full localStorage write, full-state PATCH every 1s; tabs overwrite each other in Mongo. **Main slowness source.** | Per-entity commands (`updateNote(id, patch)`) that write one IDB record plus an outbox entry; no full-state save. |
| U3 | H | `app/api/workspace/notes/route.ts:45-57` | PATCH stores an arbitrary body with no validation or size cap and echoes it. | Freeze as read-only (migration export), then delete. |
| U4 | H | `packages/notes-board/src/NotesKanban/NotesKanban.tsx:78-114` | SVAR `api.on` handlers are re-added on each deps change and never removed, so duplicate `patchNote` calls and stale `noteId` writes. | Store detach handles; route `noteId`/actions through refs. |
| U5 | H | `NotesKanban.tsx:85-99` | Parent `setState` (`patchNote`) is called inside state updaters: React warnings, double runs in StrictMode. | Compute the diff outside the updater. |
| U6 | M | `NotesKanban.tsx:70-75` | Sync effect compares stale columns/cards, so local changes echo back and in-between edits can be dropped. | Last-applied ref. |
| U7 | M | `NotesKanban.tsx:301-348` `ColIdInjector` | Global DOM injection by index; breaks after drag/rename and cross-wires multiple boards. | SVAR column templates/config. |
| U8 | H | `hooks/useCanvasScene.ts:52-69` | No `.catch` on the canvas load, so a **permanent loading state** plus an unhandled rejection. | `.catch` → error state + retry + "restore backup". |
| U9 | H | `useCanvasScene.ts:89-93`, `canvas.repository.ts:270-291` | Synchronous localStorage write of the whole scene (base64 files) on every change: jank and quota errors (swallowed); the backup is never cleared and later beats IDB. | The IDB editor buffer is the crash buffer; localStorage keeps only `{noteId, sceneVersion}` or is dropped; throttle to 2s / `pagehide`; clear on commit. |
| U10 | M | `useCanvasScene.ts:79` | Full fingerprint hash on every onChange (hover/scroll). | Pre-check `getSceneVersion(elements)`. |
| U11 | M | `useCanvasPersistence.ts:109-115` | Flush on switch is `void persist(...)`; failures are unhandled; one dirty flag is shared across notes. | try/catch; dirty state keyed by noteId. |
| U12 | M | `useCanvasPersistence.ts:54-66` | Mongo canvas mirror POSTs the full scene every save (double bandwidth, over 4.5 MB fails). | Remove the mirror (with U1). |
| U13 | M | `useNotes.ts:40`, `useNotesNavigation.ts:22`, `useRecentlyClosedNotes.ts:18`, `page.tsx:34` | localStorage read in the `useState` initializer gives hydration mismatches; `Suspense fallback={<Notes/>}` renders the tree twice. | `useSyncExternalStore` with a server snapshot; skeleton fallback (closes Meta-Issue 18). |
| U14 | M | `Notes.tsx:8-15` | Mobile mounts the desktop tree first (IDB open, canvas load) then swaps. | Render nothing or a skeleton until the experience is known. |
| U15 | H | `src/app/(dashboard)/notes/` | No `error.tsx` or editor boundary, so any Excalidraw/SVAR throw blanks the route. | `notes/error.tsx` + an `EditorErrorBoundary` around `NotesWorkspace` with "export recovery bundle". |
| U16 | L | `packages/notes-board/src/NotesCanvas/NotesCanvas.tsx:202-207` | `mousemove` listener leaks on the early-return path. | Move it below the guard. |
| U17 | L | `NotesDesktop.tsx:23-29`, `useCanvasScene.ts:7`, `useCanvasPersistence.ts:23` | `setActiveUserId` ×3 plus a `window.__UNDONE_ACTIVE_USER_ID__` global; writes go to `local-user` before the session resolves, which splits data. | A `WorkspaceProvider` mounts only after the session is known; the user id comes from context. |
| U18 | M | `NotesSidebar.tsx` (807), `NotesCanvas.tsx` (571), `WorkspaceSyncControl.tsx` (494), `useNotes.ts` (425), `sync-status-badge.tsx` (644) | The whole `notes` object is prop-drilled, so any change re-renders everything; `handleSaveNote` is a no-op. | Store with selectors (`useSyncExternalStore`); split components (see §4). |
| U19 | L | `notes.repository.ts:115,154`, canvas `catch {}` | localStorage failures swallowed; status says "saved". | Remove the localStorage cache entirely (IDB is enough). |

### 2.4 Dead code and drift (prefix `D`)
- D1: `TabLockCoordinator` (`database.ts:617-868`, about 250 lines) is unused. It is replaced by the leader lock in Phase 3; delete the rest.
- D2: `src/client/screens/dashboard/notes/validation/` (prototype IDB, a second `LocalFirstSyncCoordinator`, fixtures) is not imported. Move the needed fixtures to `__tests__`; delete the rest.
- D3: Test switches `setSimulateFailure` / `setSimulateQuotaExceeded` are in production code. Move them to a test double.
- D4: Legacy OAuth routes `oauth/authorize`, `oauth/callback`, `oauth/config.ts`, the PAT `connect` route, and env test-token fallbacks (`vault.ts:286`, `connect/route.ts:40-46`).
- D5: `MEMORY/notes-local-first-sync.md` claims PKCE and multi-tab safety that do not exist. Correct it.
- D6: Duplicate HTML renderers (`app/config.ts` vs `oauth/config.ts`), the repo-selection expression repeated 4×, JSON-to-cookie copy logic repeated 2×, two `errorResponse` helpers.

---

## 3. Target architecture

```
                ┌──────────────── Browser (any tab) ────────────────┐
UI components ─▶│ NotesStore (useSyncExternalStore, selectors)       │
                │   commands: createNote/updateNote/moveCard/...     │
                │        │ one IDB txn: record + outbox(gen from meta)│
                │        ▼                                           │
                │ WorkspaceDB (thin native IndexedDB, no mem mirror) │
                │        ▲  BroadcastChannel 'ws:<user>' {keys}      │
                │        │  → other tabs re-read those keys          │
                │ SyncLeader (navigator.locks 'notes-sync:<user>')   │
                │   only the lock holder runs SyncEngine             │
                │   SyncEngine: requestSync(reason) → debounce       │
                │     pull?since=sha (304 fast path) → apply diff    │
                │     upload missing assets → publish delta          │
                │   hashing in Web Worker (crypto.subtle)            │
                └────────────────────────┬───────────────────────────┘
                                         │ BFF (Next.js routes, maxDuration=30)
          ┌──────────────────────────────┴───────────────────────────────┐
          │ /github/connect/start  → GitHub App user OAuth (state+PKCE)   │
          │ /github/connect/callback → verify /user/installations,        │
          │        persist connection row (required), render close page   │
          │ /github/status (config health, connection, manageUrl)         │
          │ /github/pull?since=  /github/assets  /github/publish (delta)  │
          │ /github/disconnect                                            │
          │ GitHubGateway: githubFetch (timeout, Retry-After, no POST     │
          │        retry), InstallationTokenCache (DB/KV, per-installation)│
          │ CredentialResolver: session user → connection row → token    │
          └───────────────────────────────────────────────────────────────┘
```

Principles:
1. **One source of truth per layer.** IndexedDB on the client, Git on the remote. Mongo is migration-only; localStorage holds UI preferences only.
2. **Per-entity commands, not full-state saves.**
3. **Deltas, not snapshots,** in both directions. Deletions happen only via explicit delete mutations.
4. **One sync writer per user per browser** (Web Locks leader).
5. **Fail loudly and typed.** Every error maps to a `SyncState` the badge can explain: `saved_locally | syncing | synced | sync_delayed | reconnect_required | local_storage_failed | conflict_review | config_error`.
6. **One GitHub auth flow,** one credential path, strict config.

### 3.1 Proposed module layout

```
src/shared/personal-workspace/
  contracts.ts          (keep; add DeltaPublishRequest, PullSinceResponse, AssetUpload)
  errors.ts             (add GitHubConnectError codes, LocalPersistenceError)
  git-blob-sha.ts       (new: sha1("blob <len>\0"+content) for skip-unchanged)
src/client/personal-workspace/
  db/workspace-db.ts    (new thin IDB wrapper; replaces database.ts in-memory engine)
  db/outbox.ts          (generation counter in metadata)
  store/notes-store.ts  (new: external store + selectors + commands)
  sync/leader.ts        (new: navigator.locks election + BroadcastChannel)
  sync/engine.ts        (rewrite of coordinator.ts: delta pull/publish, backoff+jitter)
  sync/hash.worker.ts   (new)
  github/useGitHubConnectPopup.ts (new shared hook)
  ui/sync-status-badge/ (split: Badge, Popover, ConflictPanel)
src/app/api/personal-workspace/github/
  connect/start/route.ts, connect/callback/route.ts (replace app/install, app/callback,
     app/oauth/callback, oauth/*, connect PAT)
  status, pull, assets (new), publish, disconnect
src/server/infrastructure/github/personal-workspace/
  gateway.ts            (githubFetch, pagination, Retry-After)
  token-cache.ts        (per-installation token cache)
  credentials.ts        (replaces vault.ts fallback chain)
  config.ts             (Zod env loader, single source)
```

---

## 4. Phased execution

Each phase is a separate PR. Every phase must pass:
`npx vitest run src/shared/personal-workspace src/client/personal-workspace src/server/infrastructure/github/personal-workspace src/app/api/personal-workspace src/client/screens/dashboard/notes packages/notes-board`
and `npx tsc --noEmit --incremental false` (run `npm run prebuild` first when `packages/notes-board` changes).

### Phase 0 — Stop the bleeding (security + data loss) · ~1–2 days
Goal: no impersonation, no silent data loss, no deletes from partial publishes. Small, surgical diffs.
1. **G1, G2:** gate `x-test-*` headers and the `undone_local_user_id` cookie behind `NODE_ENV!=='production'` (headers only under `test`). Tests: a production-mode request with the header → 401.
2. **G3:** remove App-JWT discovery in `app/install` and the unverified `installation_id` acceptance in `app/callback`. Require the client secret; a missing secret → config-error page.
3. **G4, G11:** stop writing to and reading from `prisma.account` for workspace tokens (delete vault step 5 and the oauth/callback upsert).
4. **S1 (interim guard):** in `publish/route.ts`, only delete paths named by explicit `delete` mutations in the request, never "missing from payload". This alone stops cross-tab deletion even before Phase 3.
5. **S2:** remove the `useMemory` fallback writes. Surface `LocalPersistenceError` → badge `local_storage_failed` + recovery-export CTA. Block the coordinator after a hydration failure.
6. **S3:** seed `currentGeneration` from `max(outbox.generation)` / the metadata counter at init.
7. **U1:** in `notes.repository.load()`, never let the Mongo GET overwrite IDB records; use Mongo only when IDB is empty and the migration receipt is absent.
8. **U8, U15:** `.catch` on the canvas load; add `notes/error.tsx` + editor boundary.
9. **G20:** do not auto-disconnect on preflight failure.

Exit criteria: new tests for each item; a manual two-tab test (create in A, edit in B, sync) loses nothing.

### Phase 1 — One reliable GitHub connection flow · ~3–4 days
1. **Config (G9, G16, G17):** `server/.../config.ts` Zod loader for `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_PRIVATE_KEY_BASE64` (validated to contain `BEGIN`), `GITHUB_APP_REDIRECT_URI`, `WORKSPACE_ENCRYPTION_SECRET`. A production boot with invalid config → routes return a `config_error` page; `status.configHealth` lists which key is missing (no values).
2. **Gateway (G5, S15):** `githubFetch(url, {token, method, timeoutMs=5000})` with `AbortSignal.timeout`, retry only GET/HEAD on 5xx/429/secondary-403 honoring `Retry-After` (max 2), a pagination helper. Replace `httpsRequest` and every raw `fetch`. Export `maxDuration = 30` on all GitHub routes.
3. **Flow (G3, G12, G14, G15):**
   - `connect/start`: creates `{nonce, pkceVerifier, returnTo, mode: popup|page}`, stores it in the `undone_gh_state_<nonce>` cookie (30 min, `__Host-`, SameSite=Lax), and redirects to GitHub user OAuth with PKCE.
   - `connect/callback`: exchange the code → `/user/installations` (paginated) → for each in parallel, list repos (paginated) → choose: a repo named `undone-notes` → otherwise, if exactly one repo, that one → otherwise render a repo picker page (server-rendered list; POST back with the CSRF nonce).
   - No installation or 0 repos → render the "Install / grant access" page with a deep link to `https://github.com/apps/<slug>/installations/new` (per account, correct org/user `manageUrl`) and a "I've done it — continue" button that re-runs the callback logic with the saved user token (encrypted in the state cookie, short-lived).
   - Setup-URL visits without state: require a session, verify via the stored user token or ask to re-auth.
4. **Persistence (G13, G10):** write `personal_workspace_github_connections` (required; failure → error page). The vault cookie holds only `{connectionId, v}`; no token in the cookie. Installation tokens come from the `InstallationTokenCache` (in-memory per instance + DB column `cachedTokenEnc`, `expiresAt`), refreshed 5 minutes early. A mint failure → 503 `github_unavailable`.
5. **Credentials (G2, G23):** `credentials.ts`: session user → connection row → token. Nothing else. Delete the six-step fallback chain.
6. **Client (G7, G8, G22):** `useGitHubConnectPopup()` used by both the topbar and the modal; listens on `BroadcastChannel('undone-gh-connect')` + `message` (origin-checked); on popup close always re-polls `status`; the popup-blocked fallback opens `connect/start?mode=page`, which returns to `/notes?github=connected|error:<code>`. A friendly error map per `GitHubConnectError` code.
7. **Disconnect (G18, G19):** scoped cache invalidation, cookie cleared before the DB, org-aware `manageUrl`.
8. **Delete legacy (D4, D6):** `oauth/*`, PAT `connect`, `app/install`, `app/callback`, `app/oauth/callback`, `app/flow.ts` duplicates, test-token fallbacks. Update the GitHub App registration doc: one callback URL `/api/personal-workspace/github/connect/callback`, Setup URL the same.

Tests: route tests per outcome (success, 0 installs, 0 repos, multiple repos, GitHub 5xx → retry page not "0 repos", timeout, invalid state, missing config); a hook test for popup close without a message → status re-poll.
Exit: connect success rate observable (add `console.info` structured events `gh_connect_{start,success,error:<code>}` → Vercel logs).

### Phase 2 — IndexedDB as the single source of truth · ~3–4 days
1. **U1, U2, U3, U12, U19:** remove the Mongo GET from `load()`, the full-state PATCH, the canvas mirror, and the localStorage notes cache. The `/api/workspace/notes` GET stays only for the migration preflight; PATCH returns 410. `/api/workspace/canvas` POST → 410.
2. **NotesStore (U2, U13, U18):** an external store over `LocalWorkspace` with `subscribe/getSnapshot/getServerSnapshot` (empty server snapshot), selectors (`useNotebookList`, `useNote(id)`, `useActiveNoteId`), and commands that each write exactly one record + outbox entry. `useNotes` becomes a thin adapter so components migrate incrementally.
3. **WorkspaceDB rewrite (S2, S13, S16, D3):** replace the in-memory-mirror engine with native IDB transactions; byte accounting via `navigator.storage.estimate()`; `onblocked` handling; `versionchange` → close + reopen. Keep the store names and DB version-compatible (bump to v3 with a no-op upgrade plus a `metadata.outboxGeneration` key).
4. **Canvas (U9, U10, U11):** the IDB editor buffer is the crash buffer, throttled 1s; remove the localStorage scene backup (one-time migration reads old keys and deletes them after a successful IDB commit); the `getSceneVersion` precheck; per-note dirty state; awaited flush with error surfacing.
5. **Identity (U17):** `WorkspaceProvider` waits for the session; no `window` global; no `local-user` writes for signed-in users (keep `local-user` only for anonymous mode, migrated on sign-in by the existing receipt flow).

Exit: Lighthouse/React Profiler: typing in a note causes ≤1 IDB write per debounce and no network requests; reload shows the latest local edit with the network offline and with Mongo holding older data.

### Phase 3 — Delta sync engine with a leader tab · ~4–5 days
1. **Leader (S1, S9, D1):** `sync/leader.ts`: `navigator.locks.request('notes-sync:'+userId, {mode:'exclusive'})` held for the tab lifetime; fallback for browsers without Web Locks = a BroadcastChannel heartbeat election. Non-leaders send `requestSync` over the channel. Delete `TabLockCoordinator`.
2. **Cross-tab freshness (S1):** after each commit, broadcast `{type:'changed', keys}`; other tabs re-read those keys from IDB into the store.
3. **Pull delta (S4, S12):** `GET /pull?since=<sha>` → `304` if head == since; else `compare` (`GET /repos/{o}/{r}/compare/{since}...{head}`) or a tree diff of `undone/` subtrees → returns changed/removed paths + contents (no assets). Handle `truncated`. The client applies them in one IDB transaction with the existing base/local/remote conflict logic.
4. **Assets (S6):** `POST /assets` (one asset per request, ≤3 MiB raw, sha256-addressed, idempotent: the server checks the path exists first); `GET /assets/:sha` lazy download on canvas open.
5. **Publish delta (S5, S17):** the request carries `{expectedHead, mutations:[{id, op, path, content, gitBlobSha}]}` only. The server builds the tree with `base_tree` = expected head, only changed paths, explicit deletes; skips blobs whose SHA already exists; parallel 4; non-force ref update; 422 → client re-pulls (delta) and rebases. Mutation IDs are stored in the commit message trailer `Undone-Mutations:` so a lost response is acked by the next pull exactly.
6. **Engine policy (S7, S8):** `requestSync(reason)` debounced 1.5s after edits; interval 60s when visible, paused when hidden; full-jitter backoff (1s → 60s cap, never gives up); reset on online/focus; stale-head retry uses fresh delta pull + a 250–1000 ms delay.
7. **Hashing (S14):** `hash.worker.ts` with `crypto.subtle`; per-record hash cache keyed by `(id, updatedAt)`.
8. **Conflicts (S10):** count all conflict records; badge state `conflict_review`; a `ConflictPanel` with keep local / keep remote / keep both (duplicate note).

Tests: extend the existing vertical-slice scenarios: two tabs + one remote device; lost publish response; 304 path; >4 MiB workspace with images; truncated tree mock; rate-limit 403 with `Retry-After`.
Exit: GitHub API calls per idle hour per user ≤ 60 (one `304` per minute); a 500-note workspace syncs a single edit in <2s server time.

### Phase 4 — UI performance and resilience · ~2–3 days
1. **U4, U5, U6, U7, U16 (`packages/notes-board`):** detach SVAR handlers; no side effects inside updaters; last-applied ref; replace `ColIdInjector` with column templates; fix the canvas listener leak. Closes Meta-Issue (NotesKanban listener leak).
2. **U14:** render a skeleton until `useExperience` resolves; mobile never mounts the desktop tree.
3. **U13:** `page.tsx` Suspense fallback → `NotesSkeleton` (Meta-Issue 18).
4. **U18:** split `NotesSidebar` → `NotebookTree`, `SidebarSearch`, `SidebarPinned`, `NotebookContextMenu`; memoize rows by id; split `WorkspaceSyncControl` → `useGitHubConnection` hook + presentational parts; split `sync-status-badge.tsx` into Badge / Popover / ConflictPanel. Remove the no-op `handleSaveNote`.
5. Badge copy for every `SyncState` (see §3 principle 5), including the actionable fixes: "Reconnect GitHub", "Grant repo access", "Close other tabs", "Export backup".

Exit: React Profiler: a single note edit re-renders only that note's editor and its sidebar row.

### Phase 5 — Cleanup, docs, observability · ~1 day
1. Delete `validation/` (D2) after moving the needed fixtures to tests.
2. Rewrite `MEMORY/notes-local-first-sync.md` to the new architecture (remove PKCE/multi-tab claims until they are true; D5). Add the env var list and GitHub App registration settings.
3. Structured client telemetry events (`sync_cycle {ms, result, bytes}`, `gh_connect_*`) for failure-rate tracking.
4. After 2 weeks with no migration usage: delete `/api/workspace/notes` + `/api/workspace/canvas` and the Mongo notes repo (separate PR, after the reverse-import check required by the MEMORY doc).

---

## 5. Risk and rollout
- **Feature flag** `NOTES_SYNC_V2` (env + per-user override) gates the Phase 3 engine; the v1 coordinator stays available for one release. The Phase 0 guards ship unflagged.
- **Data safety:**
  - Before the Phase 2 and Phase 3 releases, the app auto-creates a recovery bundle (`local/recovery.ts`) in IDB `metadata` (latest one only) and offers a download in the badge.
  - No deletion of Mongo data until Phase 5.4.
- **GitHub App registration change** (Phase 1): register the new callback URL **before** deploying. Keep the old callback URLs pointing at a redirect shim for one release so in-flight installs still complete.
- **Rollback:**
  - Each phase is an independent PR.
  - The IDB schema change (v3) is additive, so v2 code can still read it.

## 6. Acceptance checklist (whole plan)
- [ ] No production code path honors test headers or unsigned identity cookies.
- [ ] One connect flow; every failure shows a specific, actionable message; no raw JSON pages.
- [ ] Connect works with the popup blocked, with COOP-severed openers, with org installations, with >100 repos.
- [ ] A transient GitHub outage shows "sync delayed", never "disconnected" or "grant access".
- [ ] Two tabs + two devices editing concurrently never lose or delete a note.
- [ ] A local persistence failure is visible and blocks sync; never "saved" when it wasn't.
- [ ] Idle cost ≤ 60 GitHub calls/hour/user; edits sync in <3s end to end.
- [ ] Workspaces with images over 4 MiB sync.
- [ ] Typing causes zero network requests and at most one IDB write per debounce.
- [ ] `/notes` has an error boundary and a skeleton; no hydration warnings.
- [ ] MEMORY doc matches the code.
