# CONTINUE HERE — /notes refactor handoff

Read this first if you are picking up the /notes reliability refactor with no prior context.
Keep this file current: update "Status" and "Next steps" whenever you finish a chunk of work.

## 1. What this is
- `/notes` is a local-first notes app (canvas via Excalidraw, kanban via SVAR, markdown) that can sync to the user's own GitHub repo through a GitHub App.
- Users reported many errors and an unreliable GitHub connection. A three-part audit produced the plan below.

## 2. Read in this order
1. `AGENTS.md` (repo rules: plans live under `plans/`, verification commands, MEMORY discipline).
2. `plans/notes-sync/notes-refactor-plan-2026-12.md` — **the master plan**:
   - issue register with IDs: `G*` = GitHub auth, `S*` = sync engine, `U*` = UI, `D*` = dead code;
   - target architecture;
   - phases 0–5 with exit criteria.
3. `MEMORY/notes-local-first-sync.md` — current subsystem map. Some claims there are stale: PKCE and multi-tab safety do **not** exist yet (see D5).

## 3. Key paths
| Area | Path |
|---|---|
| GitHub BFF routes | `src/app/api/personal-workspace/github/**` (`app/*` = GitHub App flow, the only connect path; `vault.ts` = identity + credentials) |
| GitHub server client | `src/server/infrastructure/github/personal-workspace/{client,crypto}.ts` |
| Local DB / sync | `src/client/personal-workspace/{local,sync,hooks,ui}` |
| Notes UI | `src/client/screens/dashboard/notes/**`, `src/app/(dashboard)/notes/**` |
| Canvas/Kanban package | `packages/notes-board` |
| Shared contracts | `src/shared/personal-workspace/*` |

## 4. Verify every change
```
npm run prebuild          # needed once (and after packages/notes-board changes) or tsc can't resolve @undone/notes-board
npx tsc --noEmit --incremental false
npx vitest run src/shared/personal-workspace src/client/personal-workspace src/server/infrastructure/github/personal-workspace src/app/api/personal-workspace src/client/screens/dashboard/notes "src/app/(dashboard)/notes" packages/notes-board
```
The baseline is now 343 tests passing and tsc clean (after Phase 1 part A).

Notes:
- `packages/interaction-builder` may show as modified after `prebuild`. It is a submodule; never commit it as part of this work.
- Git push to `th-efool/undone-site` was refused (403) for the account `jaatboy09030-create`. Commits are local until the owner pushes.

## 5. Status
### Phase 0 — DONE (commit `cd192ccd`)
- G1/G2: test identity headers only under `NODE_ENV=test`. The `undone_local_user_id` cookie is accepted only outside production. A production session failure returns `null`.
- G3: App-JWT installation guessing removed (`app/install`, `app/callback`, `app/flow.ts`). A missing `GITHUB_APP_CLIENT_SECRET` returns 503 `github_app_misconfigured`.
- G4/G11: the NextAuth `account` table is no longer read or written for workspace tokens.
- S1 (interim): `publish/route.ts` merges with the previous manifest and deletes only records named by explicit `delete` mutations (`collectExplicitDeletes`, `readPreviousManifest`).
- S2: `LocalPersistenceError` in `local/database.ts`. There is no silent memory fallback. `getPersistenceError()` blocks `SyncCoordinator.executeSync`.
- S3: `PersonalWorkspaceRepository.seedGeneration()` seeds outbox generations from stored entries.
- U1: `mergeLegacySnapshot` (`notes.repository.ts`). The legacy Mongo snapshot only fills in missing or strictly newer records.
- U8/U15: canvas load `.catch` with `loadFailed`/`retryLoad`, and edits are ignored while failed. Added `src/app/(dashboard)/notes/error.tsx`.
- G20: no change needed. It already disconnects only on a 409 (wrong account).

### Phase 1 — IN PROGRESS
See "Next steps" below. Items finished in Phase 1 are listed under "Phase 1 progress".

#### Phase 1 progress — part A DONE (see git log for the commit)
- **G5:** `httpsRequest` in `app/config.ts` now uses `fetch` with a 6s timeout.
  - Only GETs are retried (once, on 5xx/429/rate-limit, honoring `Retry-After`, max 2s); POSTs are never retried.
  - Persistent failures throw `GitHubUnavailableError`.
  - `exchangeGitHubAppUserCode` also has a timeout.
  - `status` exports `maxDuration = 30`; `pull`/`publish` export `maxDuration = 60`.
- **G6:** `getInstallationRepos` is paginated. It returns `[]` only on a real empty list and throws `GitHubUnavailableError` on transient failure.
  - Callers (`app/callback`, `app/flow.ts` resume, `app/oauth/callback`) return a `github_unavailable` error page/JSON, never the "grant access" resolver.
  - New helper: `pickWorkspaceRepo`.
- **app/oauth/callback:** probes installations in parallel and prefers the user's personal installation (H6). The resolver points at the user's own installation.
- **G12:** `tryCreateUserRepo` deleted.
- **G16:** `GITHUB_APP_SLUG` env var (defaults to `undone-notes`) for the install URL.
- **G9 (partial):** a malformed private key now logs a clear error instead of silently returning null.
- **G10:** `resolveCredentials` throws `GitHubCredentialsUnavailableError` when an installation token can't be minted, instead of reusing an expired token.
  - `status`/`pull`/`publish` respond 503 `github_unavailable` (`githubUnavailableResponse`). The coordinator shows "GitHub is temporarily unavailable…".
  - `status` rewrites the vault cookie when a token was re-minted (`credentials.refreshed`), preserving `connectedAt`.
- **G18:** disconnect invalidates only that user's installation token.
- **G7/G8:** new `src/client/personal-workspace/github/connect-popup.ts` (`openGitHubConnectPopup`), used by both `WorkspaceSyncControl` and `ConnectGitHubModal`.
  - Listens on postMessage (origin-checked) **and** `BroadcastChannel('undone-gh-connect')`.
  - If the popup closes with no message, the control re-polls `status` and runs `handleNewGitHubConnection` if the connection was saved.
  - Server result pages (`app/config.ts`, `oauth/config.ts`) share `CONNECT_RESULT_NOTIFY_JS`. Error pages stay open in full-page mode with a "Back to notes" link.
- **G17:** `crypto.ts` adds the `AUTH_SECRET` fallback and throws in production if no secret is set (the dev literal is dev-only).
- **G13:** in production, `finishGitHubAppConnection` fails the connect when the DB upsert fails (no cookie-only connections). The resume flow catches it and shows `connection_storage_failed`.

#### Phase 1 remaining (part B)
- **G14:** per-nonce state cookie (`undone_gh_state_<nonce>`), 30-minute TTL, PKCE (`code_challenge` S256) for App user OAuth.
- **G15:** Setup-URL visits without `state` (from GitHub settings) should verify the session and redirect to `/notes?github=reconnect` instead of `invalid_callback`.
- **G19:** org-aware `manageUrl` in `status/route.ts`.
  - Needs the account type. The `personal_workspace_github_connections` row has `githubAccountLogin` but no type: add a column or fetch `GET /app/installations/{id}` with the App JWT.
- **G21:** vault cookie `secure` unless on localhost; consider the `__Host-` prefix (requires `path=/`, which would broaden the cookie scope, so decide deliberately).
- **G9:** a Zod config loader plus `configHealth` (missing key names only) in `status`.
- **G22:** map error codes to friendly copy on the client (`WorkspaceSyncControl` currently shows `description`).
- **D4 / route consolidation:** one callback route and delete legacy `oauth/*` and the PAT `connect` route.
  - **Blocked on the repo owner:** the GitHub App registration's callback/setup URLs must be updated first. Ask the user before deleting routes.
  - The modal's "OAuth" button still uses the legacy `oauth/authorize` flow.

### Phase 1 part B — DONE (`fe208e29`): G14, G15, G19, G21, G9 configHealth, G22. D4 still blocked (see above).
### Phases 2–3 — DONE (`2fef7a54`): IndexedDB single source of truth, legacy import-once, Mongo mirrors removed (410), delta saves, cross-tab rehydrate, Web Locks sync leader, jittered backoff, `since`/unchanged pull, truncated-tree walk.
### Phase 4 — DONE (`52087f13`): kanban commit/echo/handler fixes, canvas mousemove listener (U16).
### D4 — DONE: `oauth/*` and PAT `connect` routes deleted, modal is App-only, `app/install` returns 503 when unconfigured. The GitHub App callback/setup URLs (`app/callback`, `app/oauth/callback`) were unchanged, so no registration update was needed. Existing PAT/OAuth vault connections keep working until disconnected. The env test-token fallback in `vault.ts` stays (tests and local dev use it).
### Phase 5 — DONE except U18. Baseline: 302 tests passing, tsc clean.
- D5 MEMORY updated. D2: `validation/` deleted; fixtures live in `src/client/personal-workspace/local/__tests__/fixtures.ts`.
- D1: `TabLockCoordinator` is now only the `WORKSPACE_MUTATED` BroadcastChannel; leader election is `sync/leader.ts`.
- S10: `ConflictPanel` (`personal-workspace/ui/conflict-panel.tsx`) beside the sync icon; `repository.resolveConflict(id, keep_local|keep_remote|keep_both)`; summary counts every stored conflict.
- S5/S6: coordinator sends only outbox-named records (all schedules if any changed; everything on first publish); new assets go through `POST github/assets` first and publish takes `assetRefs`. Publish reuses blobs whose manifest hash is unchanged, skips assets already in the manifest, creates blobs 4 at a time.
- S14 (partial): hashing only runs on pulls whose head changed (`since`) and the pull check is O(n). No worker: transaction code hashes synchronously and reads return clones, so a worker or identity cache needs an async repository rewrite.

### Deferred / remaining (next agent)
- **U18** NotesStore + component splits (`NotesSidebar`, `WorkspaceSyncControl`, `sync-status-badge`) — pure refactor, no behavior change; do with UI tests in place.
- **S14** worker hashing (see above).
- **U13/U14** skeletons skipped: conflicts with the existing "no skeletons" product decision (Issue 4 tests).
- Push to `origin` returns 403 for `pikachu-monkey`; branch `notes-refactor` is local until someone with write access pushes.

## 6. Next steps (original)
1. Finish Phase 1 part B (list above). Original recommended order, for reference:
   1. `githubFetch` with timeouts (G5);
   2. a result type for installation repos with pagination (G6);
   3. strict config and the slug env var (G9, G16, G17);
   4. a shared popup hook (G7, G8);
   5. a mint failure returns 503 instead of "disconnected" (G10);
   6. disconnect/status fixes (G18, G19);
   7. **last:** consolidate the routes and delete legacy `oauth/*` and the PAT `connect` route (D4).
   
   This last step needs the GitHub App registration's callback URLs changed by the repo owner, so confirm with the user before deleting routes.
2. Then do Phases 2–5 from the master plan.
3. After each phase:
   - update this file;
   - update `MEMORY/notes-local-first-sync.md` where behavior changed;
   - commit with a `fix(notes-sync): ...` / `refactor(notes-sync): ...` message.
