# notes — module memory

> Read on demand (not auto-loaded). Current truth only; update in the same turn as the code. Budget ≤ 300 lines.

## Personal Workspace: Local-First Durability & GitHub Sync

## Authoritative Contracts & Evidence
- Pre-plan validation evidence: [plans/local-first-github-sync-validation/](plans/local-first-github-sync-validation/)
  - `inventory.md` (E1): Legacy path inventory, unscoped localStorage keys, 10MB image stripping risk, missing GET canvas route.
  - `auth-host-assets.md` (E2): GitHub App OAuth PKCE in Next.js BFF, AES-256-GCM token storage, 3.0MB direct raw binary limit (4.5MB Vercel envelope with base64 expansion).
  - `vertical-slice.md` (E3): 9/9 passing concurrency and failure injection scenarios.
  - `contracts.md` (E4): Frozen schemas, CAS ref update rules, generational outbox ACKs, content-addressable asset deduplication.
  - `release-gates.md` (E5): Distinct R1 (offline edit), R1 Target (offline reopen), R2 (cross-device recovery + multi-device sync), R3 (checkpoints).
  - `handoff.md` (E6): FULL BUILD READY verdict.
- Production Plan: [plans/undone-local-first-github-sync.md](plans/undone-local-first-github-sync.md)
- Schema definitions: `plans/local-first-github-sync-validation/schemas/*.json` (notebook, note, asset, manifest, bundle).

## Production Subsystem Layout
- **Shared Domain Contracts (`src/modules/notes/shared/personal-workspace/`):**
  - `contracts.ts`: Authoritative TypeScript interfaces and Zod validation schemas for Notebooks, Notes (Canvas/Kanban/Markdown discriminated union), Assets, Outbox, Manifest, and Recovery Bundles.
  - `serialization.ts`: Deterministic canonical JSON serialization (`canonicalJsonStringify`), SHA-256 cryptographic hashing (`computeSha256`), and constant-time string equality (`secureTimingSafeEqual`).
  - `errors.ts`: Standardized error hierarchy (`WorkspaceError`, `ValidationError`, `CryptoError`, `StorageQuotaError`, `ConflictError`).
- **Local Storage Engine (`src/modules/notes/client/personal-workspace/local/`):**
  - `database.ts`: Transactional IndexedDB engine (`workspace_${userId}`) with multi-store transactional rollback across 7 object stores (`notebooks`, `notes`, `assets`, `outbox`, `editor_buffers`, `conflicts`, `metadata`) and `TabLockCoordinator` (Web Locks API + BroadcastChannel fallback).
  - `repository.ts`: High-level atomic repository methods (`saveNotebookAtomic`, `saveCanvasNoteAtomic`, `saveKanbanNoteAtomic`), monotonic outbox generations, and failure recovery.
  - `facade.ts`: `LocalWorkspace` unified client facade with in-memory state projection and multi-tab sync.
  - `recovery.ts`: Offline JSON recovery bundle export and import with SHA-256 checksum verification.
- **Client Sync Coordinator & UI (`src/modules/notes/client/personal-workspace/`):**
  - `sync/coordinator.ts`: Background synchronizer orchestrating local outbox drain, remote pull, CAS 422 conflict branching, and online/offline event handling.
  - `hooks/useLocalWorkspace.ts`: React 19 hook providing reactive state (`notebooks`, `notes`, `activeNote`, `syncSummary`, `commands`).
  - `ui/sync-status-badge.tsx`: Accessible visual badge representing 11 sync states (`saved_locally`, `syncing`, `synced`, `conflict`, `offline`, etc.).
  - `ui/connect-github-modal.tsx`: GitHub connection dialog: one "Connect with GitHub" button that opens the GitHub App flow (`app/install`) in a popup, plus connected-state settings.
- **Server Infrastructure & Security (`src/server/infrastructure/github/personal-workspace/`):**
  - `crypto.ts`: AES-256-GCM symmetric encryption with HKDF key derivation using `WORKSPACE_ENCRYPTION_SECRET` and `userId` salt.
  - `client.ts`: GitHub REST Git Data API client interacting with low-level Git objects (blobs, trees, commits, refs) and Contents API for empty repository bootstrap.
- **Server BFF Routes (`src/app/api/personal-workspace/github/`):**
  - `status/route.ts`: Remote connection and HEAD commit status inspection.
  - `connect/route.ts`: Credential encryption and vault cookie assignment.
  - `disconnect/route.ts`: Session vault clearing.
  - `publish/route.ts`: 4-step Git Data API push with Compare-And-Swap (CAS) 422 conflict detection.
  - `pull/route.ts`: Remote snapshot manifest and object hydration.
  - Legacy `oauth/*` and PAT `connect` routes were deleted (D4); `app/install` answers 503 `github_app_misconfigured` when the App is not configured.
  - `oauth/callback/route.ts`: OAuth code exchange, auto-creation of private repository (`undone-notes`), and postMessage HTML response.
  - `oauth/config.ts`: OAuth client credentials resolution, redirect URI helper, and HTML templates.
  - `vault.ts`: HTTP-only encrypted cookie parser, PostgreSQL database bridge (`prisma.account`), and environment fallback.

## Testing & Verification
- Unit & Integration Test Suites: 12 files, 180 tests passing (`npx vitest run src/modules/notes/shared/personal-workspace src/modules/notes/client/personal-workspace src/server/infrastructure/github/personal-workspace src/app/api/personal-workspace`).
- Live GitHub Sync Runner: (script since removed) verified against live repository `suyanamoly/undone-notestest`.
  - Live commit link: https://github.com/suyanamoly/undone-notestest/commit/c2fa6c08891760640b8f3f3d86e354d18c4bc865
  - Cross-device restore verified with 100% SHA-256 payload parity.

## GitHub App reconnect and credential lifecycle (Phase 1)
- `src/app/api/personal-workspace/github/app/install/route.ts` starts GitHub App user OAuth first when `GITHUB_APP_CLIENT_SECRET` is configured. If `GITHUB_APP_CLIENT_SECRET` is absent, it falls back to discovering existing installations via App JWT (`GET /app/installations`) instead of returning HTTP 500.
- When an existing installation is found with 0 accessible repositories, the app **never** redirects to `/apps/<app>/installations/new` (which causes the GitHub `#61238` / `#163512` configuration-page trap). Instead, it attempts auto-creating `undone-notes` or renders an In-Popup Access Resolver (`renderAppExistingInstallationAccessHtml`) with a direct link to GitHub installation settings, a "Resume Connection" action, and automatic `window.onfocus` polling.
- `src/app/api/personal-workspace/github/app/callback/route.ts` acts as a unified callback handling OAuth (`?code=...`), Setup URL (`?installation_id=...`), and In-Popup Resume (`?resume_installation_id=...`).
- `personal_workspace_github_connections` stores non-secret installation/repository/account IDs in PostgreSQL. Do not persist installation access tokens there. `vault.ts` mints short-lived tokens on demand; in local development where PostgreSQL is offline or unmigrated for `'local-user'`, `vault.ts` falls back to decrypting or refreshing using the cookie's `installationId`.
- GitHub App registration must list `/api/personal-workspace/github/app/oauth/callback` or `/api/personal-workspace/github/app/callback` as an OAuth callback URL and `/api/personal-workspace/github/app/callback` as its Setup URL with Redirect on update enabled.
- The status endpoint (`status/route.ts`) and `ConnectGitHubModal` surface `manageUrl` so users can adjust repository access on GitHub without disconnecting.

## Notes sync repair implementation (Phase 2)
- `PersonalWorkspaceDatabase.runTransaction` serializes transactions per engine instance; `clear()` uses the same atomic transaction path. Do not call `runTransaction` from inside its callback (would wait on the current queue slot).
- `NotesRepository.save` now awaits every local workspace receipt before calling the legacy notes API. It reports local persistence failure separately from a remote API failure; pending outbox data wins over a stale API snapshot during reload.
- Canvas IndexedDB commits scene, extracted assets, and outbox together. Canvas Mongo/API writes are compatibility mirrors issued only after that local commit; a failed local commit leaves the canvas dirty/error and cannot be converted into localStorage success.
- Canvas debounce cleanup flushes committed local persistence on note switch/unmount, and stale saves do not clear a newer dirty generation. Browser unload remains guarded by the unsaved-changes prompt and best-effort recovery buffer.
- Phase 2 transaction serialization is per `PersonalWorkspaceDatabase` instance. Cross-tab same-record conflict handling and continuous pull/reconciliation remain Phase 3+ work.

## Continuous pull and live view reconciliation (Phase 3)
- Pull consumes the server's top-level `{ commitSha, manifest, notebooks, notes, assets, schedules }` response. The status endpoint only reports connection/repository details and must not be treated as a remote head-SHA source.
- Every sync cycle pulls and validates a complete manifest-backed snapshot, including empty-outbox cycles. Apply is one IndexedDB transaction, preserves entities with pending/in-flight mutations, and advances `githubRemoteCommitSha` only with that verified snapshot; publish acknowledgement deletes only exact batch IDs and records its confirmed commit SHA atomically.
- Deletions are followed only within one repository. `pull` names its `repoFullName` and `applyRemoteSnapshot` stores it (`githubRepoFullName`); after a switch every local record is kept and queued for the new repository, and a note that differs in both becomes a conflict.
- Remote snapshot application raises a separate repository event so `LocalWorkspace` refreshes mounted views without making the pull look like a local edit. Local save-success events schedule a debounced sync; online, focus, visibility, and periodic triggers provide catch-up.
- Transient sync failures retry with bounded exponential delays. Authorization failures surface reconnect-required. Exact cross-device semantic conflict policy and preventing all divergent Git writes remain Phase 4 work; this protocol does not claim zero conflict probability.

## Race recovery and lossless publication (Phase 4)
- `publish/route.ts` requires the client’s explicit expected remote commit, verifies current branch HEAD before creating Git objects, and rechecks the expectation through `GitHubGitDataClient.updateRef({ expectedSha })`. The final GitHub ref PATCH remains non-force; 422 is a retryable stale-head signal.
- Coordinator retries a stale head by pulling and applying the verified snapshot, then rebuilding the publication against the new SHA, with at most three immediate attempts before retaining the outbox and scheduling retry.
- On remote apply, compare each dirty record with the previous verified per-record hash. If local and remote both diverged from the same base, atomically store base/local/remote payloads in IndexedDB `conflicts`; dirty local state remains active, including deletion-vs-edit and notebook/note/asset/schedule records. These automatic recovery records do not show as user-action conflicts.
- If a publish response is lost after the ref moves, the next pull compares each queued mutation’s final state to the verified remote snapshot and acknowledges only the exact matching outbox IDs. No acknowledgement occurs on a mismatch.
- The GitHub App path does not create merge commits or force-update refs. Serverless multi-instance serialization is not implemented; non-force ref updates and expected-head checks remain the concurrency boundary.

## Migration, recovery and payload guards (Phase 5 implementation)
- `PersonalWorkspaceRepository.getMigrationInventory()` reads one verified IndexedDB snapshot, validates every referenced canvas/kanban asset, and returns per-record hashes, counts and byte totals without mutating the outbox.
- GitHub connection preflight inventories local IndexedDB, user-scoped legacy note cache, unscoped legacy canvas primary/backup keys, legacy Mongo/API notes, and the selected repository before starting the coordinator. It requires explicit merge confirmation, refuses another Undone account's manifest, blocks ambiguous/missing legacy canvases, and blocks legacy/local shared records so personal sync cannot silently copy them.
- Legacy Mongo notes merge by stable ID with local records taking precedence. Same-ID divergent legacy versions are retained as automatic recovery records; a receipt records source counts/hash and the resulting local inventory. The original Mongo and browser sources are not deleted.
- Publish validates each asset and all note references before creating Git objects; pull rejects missing/corrupt manifest assets and any note whose required asset is absent. A canvas is not considered synchronized from a snapshot with incomplete assets.
- One publish request is capped at 4 MiB JSON to remain below the deployed serverless request-body ceiling. Oversized workspaces retain their local outbox and receive an actionable error; payload splitting is not implemented.
- The current app shell has no service worker. Offline edits work only after the app/workspace is already open and provisioned; offline reload/reopen is not supported or promised. IndexedDB may be evicted, so use the built-in recovery export. No legacy cleanup or automatic rollback to Mongo is permitted until restore and reverse-import have been demonstrated.

## Idle sync loop prevention, scene fingerprinting & descriptive commit messages
- `useCanvasScene.ts` keeps the id its scene was loaded for (`loadedId`) and reports `loading` until that is the open note. The editor takes `initialScene` only once, when it mounts, so it must never mount before then. Unsaved refs are cleared on a switch, after the old note is flushed.
- `canvas.adapter.ts` (`sanitizeCanvasAppState`, `getCanvasSceneFingerprint`) and `repository.ts` (`sanitizeCanvasAppStateForStorage`) strip volatile Excalidraw DOM/hover/selection/resize properties (`width`, `height`, `offsetLeft`, `offsetTop`, `name`, `cursorButton`, `hoveredElementIds`, `selectedElementIds`, etc.) and element `versionNonce`/`updated`/`seed` before comparing or persisting scenes. `useCanvasScene` ignores `onChange` callbacks whose semantic fingerprint matches the last saved scene.
- `NotesDesktop.tsx` and `CanvasScreen.tsx` no longer call `notes.actions.patchNote(selected.id, {})` after `canvas.saveNow()`, eliminating the 7–16ms double-save echo loop.
- `useNotes.ts` fingerprints durable notebooks/notes state (`getPersistentStateFingerprint`) and separates UI-only selection/sort/filter changes (`updateViewPreference`) so initial load and note/notebook selection never trigger `notesRepository.save`.
- `NotesRepository.syncWithLocalWorkspace` diffs each notebook and note against existing IndexedDB records (`isNotebookUnchanged`, `isNoteMetadataUnchanged`) and enforces monotonic `updatedAt` (`resolveMonotonicUpdatedAt`).
- `PersonalWorkspaceRepository` (`saveNotebookAtomic`, `saveCanvasNoteAtomic`, `saveKanbanNoteAtomic`, `saveScheduleTaskAtomic`) skips semantic no-ops without advancing `updatedAt` or adding outbox entries, and coalesces consecutive pending `update` entries for the same entity.
- `publish/route.ts` (`buildPublishCommitMessage`) generates descriptive commit messages summarizing created/updated/deleted notebooks, notes (with notebook context), tasks, and assets from `mutations`, and short-circuits when `treeSha === baseTreeSha`.


## Notes Workspace & Kanban UX/UI Polish
- **Topbar Action Controls & Unified Sync Icon:** Removed `NotesSaveStatus` from the breadcrumb completely. Consolidated GitHub connection status, outbox sync queue, and local/remote saving into a single 30px ghost icon button (`SyncStatusBadge iconOnly={true}`) when connected. Unconnected state retains `Connect GitHub` button while rendering any local/queue status as icon-only. Icon dynamically reflects saving (`Loader2`), queued mutations (`CloudUpload` + indicator dot), syncing (`Cloud` pulse), synced (`CloudCheck`), offline, or error, with full repository link, manual sync, and settings inside the popover dialog. `topbarBtn` (Share) and `moreBtn` unified alongside the sync icon as 30px ghost buttons.
- **PC layout (2026-12-22):** `NotesDesktop.tsx` frames `desktop/`: `Sidebar` (one column, collections and notebook tree, drag a note onto a notebook), `Library` (start page, notebook, favorites, trash), `TasksPanel`, `ItemMenu`/`Menu`, `Dialogs`, `ui.module.css`. The open page lives in browser history through `hooks/useNotesView.ts`, shared with the phone, as are `useCreateItem`, `components/NotePreview` and `notes.utils.ts`. Sidebar state: localStorage `undone_notes_sidebar`.
- **PC deletes:** "Move to trash" sets `archived`; "Delete forever" exists only in Trash. `deleteNote`/`deleteNotebook`/`archiveNotebook` take `confirmed = true` to skip the native confirm. Drawings are stored outside the notes state, so `useNotes` reads them before a delete (Undo) and copies them on Duplicate through `canvasRepository.copyTo`.
- **Sharing a note:** `components/ShareDialog` (desktop and phone) is the one entry point: tick a cohort, or "Anyone with the link"; below that "Send as a text file" and "Copy as text" (`client/notes/noteCopy.ts`: a board becomes task lists, a drawing gives its words only).
  - Readers open the note itself at `/notes/s/<id>`, never a handed-out copy. Postgres `SharedNote`/`SharedNoteCohort`/`SharedNoteSave` say who may read it; Mongo `shared_note_contents` and GridFS `shared_note_pictures` hold what they read. Rules: `server/sharing/sharing.ts`; contract and limits: `shared/sharing.ts`; routes: `/api/notes/shared/**`.
  - `client/sharing/noteSharing.ts` (started by `useNotes`) sends a shared note again 10 s after the last save, when the page is hidden or closed, and when back online. A send names the version it was made from; a stale one is refused. Trash or delete stops sharing; stops the server has not confirmed wait in localStorage `undone.notes-unshare.<userId>`.
  - With no cohort and no link left, contents and pictures are deleted at once. A note taken down by a cohort keeps its row, so it cannot return there. The guest account reads only. Content is capped at 4.3 MB (Vercel takes 4.5 MB per request); video and sound stay on the device.
  - Turning the link off gives a note that stays shared (or was taken down) a new id, so the old link never works again. Its owner gets a `note_taken_down` note when a cohort takes it down. The share windows say that later changes are shared too, and which cohorts are public; the open note says "Shared".
  - The cohort page's Archives tab is `shared/archives/Archives.tsx`.
- **Pictures on a canvas:** `@undone/canvas` renders images, animated GIFs, video and audio natively via `media` objects (`doc.assets` + `storedPictures`), with `sceneBridge` + `canvasRepository` rehydrating v2 `doc.assets` and keeping v1 `image` compatibility for `restorePastedMedia` and sharing. Stored records may still hold `shared`/`permission`/`sharedWith`/`publicLink`: the stored schema accepts `shared` and `permission`, the UI ignores all four.
- **Notes from before logging in** live in the `local-user` workspace. `NotesFromBefore` (start page, desktop and phone) says so and copies them over only when asked; the originals stay, and ids copied once (`broughtOver` metadata) are not offered to anybody again.
- **Shortcuts:** `/` search, `[` sidebar; `N`, `Shift+N`, `O` remain host-reserved (ignored by `@undone/canvas/react`).
- **Clean Kanban Creation:** `INITIAL_CARDS` emptied in `NotesKanban.tsx`. `createNote` initializes `kanbanColumns` (To Do, In Progress, Review, Done) and `kanbanCards: []`.
- **Board UI (2026-12-29, plan `plans/notes-sync/2026-12-29-board-concept.md`):** own renderer in `packages/notes-board/src/NotesKanban`. `NotesKanban.tsx` holds state and `commit` (one undo step each; `revertStep` in `board.ts` takes back only what that step changed). Views: Board (with rows by label or priority), Week, Table; which one is open is kept per browser (`undone_kanban_prefs_v1:<noteId>`), never in the note. Board settings (labels, fields, automations, background, day limit) are `kanbanBoard` in the editor and `kanbanData.board` in storage.
- **Board on a phone (≤768px):** `PhoneKanban.tsx` is its own interface: swipe a card right to finish it, left for its sheet, hold 260 ms to lift it onto a column name. `Sheet.tsx` adds one history step per sheet so Back closes it. Real touch must be tested through CDP touch events; mouse events miss scroll cancelling.
- **Board speed:** `CardGroups.tsx` draws cards in memoised groups of 20. Anything a card shows must be in `look` or `marks`, or it will not redraw. No `will-change` or `:has()` per card: at 1,000 cards they stalled dragging for seconds. `.track` must stay the only positioned ancestor of the cards.
- **Board inputs:** `data-composite-input` makes an input see-through with `!important` inside `@layer`, which no board rule can beat. Leave it off inputs that need a visible box.
- **Board and the rest of the app:** `KanbanEditorWrapper.tsx` passes the timer, calendar links and pictures in as `host`, and copies dated cards to Tasks (`tasks/boardTasks.ts`). Timer minutes wait in `undone_card_time_v1` until the board is open to take them. Viewers of a shared board get the Board view only, without history, files, linked notes or archived cards (`sharing/content.ts`).

## Self-Healing Local Save & Conflict-Free Git Tree Architecture
- **Zero Zombie-Blobs on Delete:** `publish/route.ts` inspects `baseTreeSha` and passes `{ path, mode: '100644', type: 'blob', sha: null }` to `client.createTree` for any previously tracked `undone/*` file that is no longer present, removing deleted files from the Git tree instead of retaining them indefinitely.
- **Manifest-Authoritative Hydration:** `pull/route.ts` filters pulled notes and notebooks to only paths recorded in `manifest.notes` and `manifest.notebooks`, automatically ignoring any legacy zombie blobs that existed in the remote tree and eliminating manifest-vs-tree count discrepancies.
- **Anonymous-to-Authenticated Session Migration:** `pull/route.ts` allows pulling if `manifest.workspaceId === 'local-user'` or `user.id === 'local-user'`, preventing false HTTP 409 rejections when users sign in or sessions transition.
- **Self-Healing Local Persistence:** `PersonalWorkspaceDatabase.runTransactionExclusive` automatically re-opens invalidated IndexedDB handles and falls back to in-memory transaction commits on browser I/O anomalies; `LocalWorkspace` uses non-throwing `normalizeNotebookRecord` and `normalizeNoteRecord` to sanitize field anomalies before save, and validates canvas assets with `{ isChunked: true }` so local saves never fail on benign user inputs or direct HTTP limits.
- **Accurate Sync Status & Icon-Only Bounds:** `SyncStatusBadge` guards inline action buttons with `!iconOnly` to eliminate top-bar button overflow in 30x30 icon mode. Remote errors (such as network unavailability or remote sync retry backoff) are labeled `Sync delayed (saved locally)` while preserving `Local save failed` solely for genuine local storage persistence failures.

## Refactor (2026-12) — reliability hardening
- Plan: `plans/notes-sync/notes-refactor-plan-2026-12.md`. Handoff / status: `plans/notes-sync/continue-here.md` (read first).
- Identity: `vault.resolveAuthUser` honors `x-test-*` headers only under `NODE_ENV=test`; the `undone_local_user_id` cookie only outside production. Workspace tokens never use the NextAuth `account` table.
- GitHub App flow requires `GITHUB_APP_CLIENT_SECRET`; installations are always verified via `/user/installations` (App-JWT discovery removed). Optional `GITHUB_APP_SLUG`.
- Transient GitHub failures are typed: `GitHubUnavailableError` (connect flow) and `GitHubCredentialsUnavailableError` (vault). Routes answer 503 `github_unavailable`; never "disconnected" or "0 repos".
- Popup results: `src/modules/notes/client/personal-workspace/github/connect-popup.ts` + `CONNECT_RESULT_NOTIFY_JS` (postMessage + BroadcastChannel `undone-gh-connect`).
- Publish deletes only records named by explicit delete mutations and merges the previous manifest (stale tabs can't delete others' notes).
- Local DB: no silent in-memory fallback; `LocalPersistenceError` + `getPersistenceError()` blocks sync. Outbox generations are seeded from stored entries.
- GitHub App connect (Phase 1B): per-nonce state cookie (`appFlowCookieName(nonce)`, 30 min TTL), PKCE S256 for App user OAuth, Setup-URL visits without `state` redirect to `/notes?github=reconnect`, org-aware `manageUrl`, `configHealth` (missing env names) in `status` when disconnected, cookies `secure` outside development, friendly error copy via `describeConnectError`.
- **Supersedes the Phase 2 / "Self-Healing" bullets above:** IndexedDB is the single source of truth. `NotesRepository.load()` reads IndexedDB only; legacy localStorage/Mongo data is imported once (`legacyMigrationReceipt`). The notes PATCH and canvas POST API routes return 410; there is no Mongo mirror. Saves are deltas against a reference baseline (only changed objects written, only baseline-missing ids deleted).
- Canvas: the editor buffer lives in IndexedDB (throttled 1s, flushed on pagehide/note switch); legacy localStorage canvas keys are removed on clear.
- Multi-tab: `WORKSPACE_MUTATED` BroadcastChannel → other tabs `rehydrate()` and reload when they have no unsaved edits. Only the Web Locks leader tab (`sync/leader.ts`) runs auto-sync. Coordinator backoff is jittered, capped at 60s, never gives up; pull sends `?since=` and accepts `{unchanged:true}`. Truncated Git trees are walked under `undone/` only.
- Kanban: `NotesKanban` commits via refs outside state updaters and ignores its own echoes (`lastAppliedRef`).
- Conflicts (S10): `ConflictPanel` lets the user keep mine / take other / keep both; `resolveConflict` queues the chosen version. Publish is a delta (S5): only outbox-named records plus `assetRefs` for assets uploaded via `POST github/assets` (S6); the server reuses unchanged blobs and merges the previous manifest. `TabLockCoordinator` is broadcast-only (D1).
- Done: worker hashing (`local/workerHash.ts`, `sha256Async`). Pending: component splits (U18). See `plans/notes-sync/continue-here.md`.
- Phones: `src/client/mobile/screens/Notes/` (home, list, editor). `HomeScreen` mounts `WorkspaceSyncControl` for the whole visit, so phones sync to GitHub too. `CanvasRepository.rescueAnonymousDrawing` copies drawings older phone builds saved under `local-user` into the user's still-blank note, once.
- Boards: the editor uses `{id, column, label}`, storage uses `{id: string, columnId, title, order}`. Convert only through `client/notes/adapters/kanban.adapter.ts`.

## Keeping things from lessons (capture)
- Plan and reasons: `plans/notes-sync/2026-12-28-feed-capture-plan.md` (§10 is how things organise themselves).
- `shared/capture/` is what other modules may use. `useLessonCapture(player, lessonId, chunkId)` returns `tools` and a `layer` to render inside the fullscreen element. It loads `client/capture/store.ts` only at the first use. The player side is `cohort/client/play/hooks/usePlayCapture.ts`.
- `arrange.ts` is pure: `insert`, `remove`, `lift`, `tidy`, `mergeCaptures`. A block is every element with `customData.capture` and one group id. Whatever a person drew or moved stays; only blocks after the new one make room.
- Notebook `capture` = { cohorts, settings, forNew? }; note `capture` = { keys, settings, lessons?, removed? }. Notes are found by `capture`, never by title, and new ids are worked out from the place so two devices make the same record.
- Every write goes through `LocalWorkspace.exclusively` (Web Lock `notes-write:<user>`, plus a queue within the tab). It is not re-entrant: inside it use `writeCanvasScene`, not `saveCanvasScene`. End with `announce()`.
- An open editor saves with the capture ids it has shown (`knownCaptures`), so an old editor can neither drop a new block nor bring back a removed one. Open editors take in outside changes through the `incoming` prop of NotesCanvas.
- Two devices that only added or removed captures merge by themselves (`mergeNotes`); anything else is still a conflict for the person.
- Pictures (`frame.ts`): a readable `<video>` is drawn; otherwise this tab is captured (`getDisplayMedia` + `restrictTo`, else `cropTo`); if neither works, the cover and the time are kept. Phones cannot capture a tab. The first tab picture asks the person, and the stream stays open until they leave the player.
- Sync from the player: `client/personal-workspace/sync/run.ts`, also used by `WorkspaceSyncControl`.
- Settings: `CaptureSettingsDialog`, opened from the notebook menu (desktop and phone) and from the lesson list in the player. Uses named presets (`shared/capture/looks.ts#lookOf`) and a live flat-layer sliding preview drawn with the real rules.
- **Learning OS & Collab (`packages/notes-board` + `shared/personal-workspace/canvasMerge.ts` + `server/collab/collabHub.ts`):** `undoneBlocks.tsx` + `learningBlocks.tsx` register learning blocks (`extractFlashcards`/`extractBacklinks`, `aiSynthesis.ts`); `canvasMerge.ts` runs 3-way merge; `SharedNotePage` + `/api/notes/shared/[id]/collab` + `httpCollabTransport.ts` power live multi-cursor co-editing via `@undone/canvas/collab`.
- **Notes MCP (`packages/notes-mcp` + `server/mcp/mcpKeys.service.ts` + `/api/notes/mcp/*`):** 19-tool MCP server (10 Notes tools + 9 Cohort Creation tools via `/api/cohort-builder/mcp` & `CohortMcpAdapter`) running via LocalDir (`--dir`), Cloud (`--key`, Pro+), or Hosted HTTP (Elite+); Bearer auth & scopes live in `src/server/infrastructure/mcp/mcpAuth.ts`. Keys made under a cohort's Your Claude carry live-cohort scopes and open no notes.

## Pages of tiles, tasks and the timer
- A new note, and any note made only of tiles, opens in the tile editor (`packages/notes-board/src/NotesTiles`); older drawings and notes lessons write to (`forLessons`) keep the drawing editor. `isTilePage` decides. If something that is not a tile arrives, the page switches to the drawing editor, which shows tiles but does not edit them.
- Who owns what: the page owns its words, pictures, tables, boards, joins, study cards, finding and exporting. Notes owns name, notebook, sharing, sync, trash, tasks, timer and calendar. They meet in one prop, `page` (`PageLink`), made by `hooks/useNotePage.ts`. On computers `page.toolbar` is a slot in the top bar where the page puts Study, Tidy, Find, Export and Shortcuts; on phones they float on the page. With a mouse, hovering a seam between joined tiles shows scissors (`cut`), and hovering just outside an edge shows a plus: a click there adds a joined note (`hintAt`). On touch, a double tap by an edge does the same and Pull out in the bar separates. Markdown is applied to the whole line up to the caret on every input (`applyMarks`), never only right behind the mark, or fast typing misses it. Words on a tile stay at 4.5:1 or better on every fill, also at 80% (test in `logic.test.ts`). The bar takes the page's colour through `:has([data-notes-canvas='tiles'])`.
- A tile is stored as a canvas object: `undone:tile` block, or `media` with `meta.tile` for pictures and files (only media objects keep their bytes). `elements.ts` turns each into a plain rectangle or picture plus a `:words` text, for sync, sharing and thumbnails. Study history (`tile.sr`) is taken out when a note is shared (`shared/sharing.ts`).
- Borders and edges (`hintAt`, `seamAt`, `dockAt` in `engine.ts`): what a press does depends on where it lands. On a seam: scissors and + (`cut`, `between`); by an edge: a ghost of the note that would be joined there; right-click or a 480 ms press opens the menu of that place (`placeMenu`). A finger has no hover, so its first tap shows the hint and the second acts. `joinNext` makes the next created, pasted or dropped tile join there. The app `tsc` skips `packages/`: check the engine on its own.
- Reach of those marks: a resting mouse gets 30 px at a seam (at most 35% into a small note) and 56 px beside an edge (`near` in `hintAt`); right-click keeps the tight 7 and 26 px so a note still gets its own menu; a finger gets 20 and 56.
- Unsticking: two quick presses just inside the edge of a joined note (`onRim`, `pressRim`, 24 px, 28 for a finger, 16 while writing in it) set `unstuck`: it looks loose, and the next drag takes only that note (`pull`). A plain drag always takes the whole shape. Esc puts a drag back (`undoDrag`). Where sides differ, the shorter note widens onto the longer one (`FLARE` in `place`); equal sides stay flush. Changing a width clicks into line with a note stacked on it.
- Top bar over a tile page: the page shows one Share button (`PageLink.share` first, then the exports) and CSS hides the app's own; boards and old drawings keep the app's. GitHub is one button, which opens the connect window (also has the backup); the status icon shows only when connected or when something failed. No note menu here: it is in the sidebar.
- Archive is `away` on notes and notebooks (`isAway` in `notes.adapter.ts`); `archived` still means Trash. Lists leave it out, search does not. `parentId` on notebooks is stored but has no screen yet.
- Lesson captures on a tile page are tiles (`lessonTiles` in `NotesTiles/elements.ts`); `tile.lesson` keeps what `shared/capture/arrange.ts` knows them by.
- Tasks (`client/notes/tasks/`): `useTaskLife` runs reminders (only while Notes is open) and `carry.ts`, which takes tasks to other devices with the GitHub sync. Ticking a repeating task leaves a done copy (`done:<id>~date`) and moves it on.
- Tasks: a to-do on a page with a day becomes a task with id `page:<noteId>:<title>` (`tasks/pageTasks.ts`). The page owns its words and day; it can be ticked from both ends (`pageDone` is what the page said last). Days are written as dates when typing or pasting ends, never as "tomorrow".
- `UnifiedTask.minutes` is the length; `timeStr`/`endTimeStr` stay `3:00 PM`. All go into the synced schedule record, but tasks are still not read back from it on a second device.
- `tasks/focusTimer.ts`: one timer per browser, kept as the moment it ends. A finished round adds to `task.rounds` and the study-room focus streak, once even with several tabs open.
- Calendars are one way: Google and Outlook links and an `.ics` file (`tasks/calendar.ts`). Two-way needs account sign-in and is not built.
- Phones use the same `TasksPanel` and `FocusPill` with a `phone` prop. The task list is a layer of `NotesMobile` (`view.tasks`), so the back button works. A locked phone holds page timers back: the round is counted when the page is looked at again.
- Words in pictures are read on the device with `tesseract.js` (`readPicture.ts`); the reader itself is fetched from its CDN the first time.
- After changing `packages/notes-board`, run `npm run build:notes`; the app uses `dist`.
