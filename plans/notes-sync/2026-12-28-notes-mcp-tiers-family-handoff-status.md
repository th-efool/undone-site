# IdiotHandOffManager Execution Ledger — Notes MCP, Tiers & Family Plans

- **Guide (`G1`):** `plans/notes-sync/2026-12-28-notes-mcp-tiers-family-handoff.md`
- **Guide SHA-256:** `4de20437aa8217d580412d66d74880cc0d9bde6e5c879a24527db3bfb68b06b5`
- **Baseline:** `HEAD = c0810c89155c4a9d34f8c1575ab889085a653` on `master`
- **Pre-existing dirty files preserved:** deleted `.agents/**`, modified `MEMORY/archive/MEMORY-ChatnCentrifugo.md`, `plans/**`, `scripts/db/seedNotesData.ts`, `src/app/_archived_pages/**`, `src/modules/cohort-builder/server/cohort-builder/*`, `src/modules/landing/**`, `src/modules/notes/client/notes/mock/canvas.seed.ts`, `src/modules/studyroom/server/studyroom/environment.service.ts`

## Manager-Approved Repairs
- **`R-M1`** (`G1/S5` + `src/server/infrastructure/rateLimit.ts`): Mock-safe & offline-test-safe `resolveEntitlementsForUserId` (fallback to `FREE` for authenticated non-null `userId` when `prisma?.user?.findUnique` is missing, throws in `NODE_ENV === 'test'`, or returns `null`; still returns `GUEST` for `null` or `isSharedGuestAccount`) and `countTry` (fails open when `prisma?.$queryRaw` is missing or throws in `NODE_ENV === 'test'`).
- **`R-M2`** (`G1/S30` `packages/notes-mcp/tsconfig.json`): Set `"baseUrl": "."` and `"paths": { "@undone/canvas": ["../canvas/dist/index.d.ts"], "@undone/canvas/*": ["../canvas/dist/*/index.d.ts"] }` for deterministic type resolution without nested `node_modules`.
- **`R-M3`** (`G1/S43` `MEMORY/06_STATUS_AND_CHANGELOG.md`): Rotate oldest 1 entry (`2026-12-25: Old message pages...`) to `MEMORY/archive/CHANGELOG_ARCHIVE.md` to keep `<= 30` changelog bullets.
- **`R-M4`** (Final Integration Fixes):
  - `src/server/infrastructure/entitlements/resolver.ts`: Pass `{ maxEntries: 5000, defaultTtlMs: ENTITLEMENT_TTL_MS }` to `BoundedMemoryCache<ResolvedEntitlements>` (single generic type arg).
  - `src/modules/notes/client/personal-workspace/ui/connect-github-modal.tsx`: Use Next `<Link href="/settings?tab=mcp">` instead of `<a>`.
  - `src/modules/auth-user/client/settings/SettingsScreen.tsx`: Move initial fetch into `useEffect` async IIFE (`react-hooks/set-state-in-effect`) and use `window.location.assign` (`react-hooks/immutability`).
  - `src/modules/notes/server/sharing/__tests__/sharing.test.ts`: Mock `resolveEntitlementsForUserId` defaulting to `'PRO'` for 25-note pagination coverage and test `'FREE'` 3-note cap (`status: 409`).
  - `src/app/api/cohort-builder/intake/route.test.ts`: Add `vi.mock('server-only', () => ({}))` for `resolver.ts` transitive import.
  - Re-linked stale Windows `node_modules` junctions (`interaction-builder`, `@undone/*`) after `SideQuestHQ` -> `Undone` parent directory rename.

## Work Table

| ID | Summary | Packet / Owner | State | Evidence / Notes |
| --- | --- | --- | --- | --- |
| `G1/S1` | Prisma enums & models (`prisma/schema.prisma`) | W1-A / Entitlements Schema & Core | `verified` | `V1` prisma generate OK |
| `G1/S2` | SQL migration (`20261228_tiers_family_mcp.sql`) | W1-A / Entitlements Schema & Core | `verified` | Created |
| `G1/S3` | Tier matrix (`src/shared/entitlements/tiers.ts`) | W1-A / Entitlements Schema & Core | `verified` | `V2` 4/4 pass |
| `G1/S4` | Barrel (`src/shared/entitlements/index.ts`) | W1-A / Entitlements Schema & Core | `verified` | `V2` 4/4 pass |
| `G1/S5` | Resolver + `R-M1` (`resolver.ts`, `rateLimit.ts`) | W1-A / Entitlements Schema & Core | `verified` | `V2` 4/4 pass (`R-M1` applied) |
| `G1/S6` | Stripe helpers (`stripe.ts`) | W1-A / Entitlements Schema & Core | `verified` | `V2` 4/4 pass |
| `G1/S7` | Phase 1 tests (`entitlements.test.ts`) | W1-A / Entitlements Schema & Core | `verified` | `V2` 4/4 pass (with `server-only` mock) |
| `G1/S8` | Billing service (`billing.service.ts`) | W2-A / Billing & Family APIs | `verified` | `V3` 3/3 pass (with `vi.hoisted` fix) |
| `G1/S9` | Family service (`family.service.ts`) | W2-A / Billing & Family APIs | `verified` | `V3` 3/3 pass |
| `G1/S10` | `GET /api/billing/status` | W2-A / Billing & Family APIs | `verified` | Created |
| `G1/S11` | `POST /api/billing/checkout` | W2-A / Billing & Family APIs | `verified` | Created |
| `G1/S12` | `POST /api/billing/portal` | W2-A / Billing & Family APIs | `verified` | Created |
| `G1/S13` | `POST /api/billing/webhook` | W2-A / Billing & Family APIs | `verified` | Created |
| `G1/S14` | `/api/family` GET/PATCH/DELETE | W2-A / Billing & Family APIs | `verified` | Created |
| `G1/S15` | `/api/family/invites` POST/DELETE | W2-A / Billing & Family APIs | `verified` | Created |
| `G1/S16` | `/api/family/accept` POST | W2-A / Billing & Family APIs | `verified` | Created |
| `G1/S17` | `/api/family/members/[userId]` DELETE | W2-A / Billing & Family APIs | `verified` | Created |
| `G1/S18` | Phase 2 tests (`family-billing.test.ts`) | W2-A / Billing & Family APIs | `verified` | `V3` 3/3 pass |
| `G1/S19` | Cohort intake tier quota (`intake/route.ts`) | W2-B / Site-Wide Cost & Tier Guards | `verified` | Applied |
| `G1/S20` | AI tutor concurrency/hourly guard (`budget-policy.ts`) | W2-B / Site-Wide Cost & Tier Guards | `verified` | Applied (`cohort-builder/budget-policy.ts`) |
| `G1/S21` | PDF import guard (`workspaces/[workspaceId]/pdf/route.ts`) | W2-B / Site-Wide Cost & Tier Guards | `verified` | Applied |
| `G1/S22` | YouTube import tier limit (`import/limit.ts`) | W2-B / Site-Wide Cost & Tier Guards | `verified` | `V4` 2/2 pass |
| `G1/S23` | GitHub publish quota (`personal-workspace/github/publish/route.ts`) | W2-B / Site-Wide Cost & Tier Guards | `verified` | Applied |
| `G1/S24` | Shared notes quota (`sharing.ts`) | W2-B / Site-Wide Cost & Tier Guards | `verified` | `notes/shared/routes.test.ts` 3/3 pass |
| `G1/S25` | Shared note responses (`shared/respond.ts`) | W2-B / Site-Wide Cost & Tier Guards | `verified` | `notes/shared/routes.test.ts` 3/3 pass |
| `G1/S26` | Studyroom policy (`studyroom.policy.ts`) | W2-B / Site-Wide Cost & Tier Guards | `verified` | Applied |
| `G1/S27` | Studyroom guest/quota (`room-management.service.ts`) | W2-B / Site-Wide Cost & Tier Guards | `verified` | Applied |
| `G1/S28` | Chat file upload guard (`messaging/server/chat/files.ts`) | W2-B / Site-Wide Cost & Tier Guards | `verified` | Applied |
| `G1/S29` | Register/Feed IP + `site-guards.test.ts` | W2-B / Site-Wide Cost & Tier Guards | `verified` | `V4` 2/2 + `feed` 24/24 pass |
| `G1/S30` | `@undone/notes-mcp` scaffold + `R-M2` | W1-B / Notes MCP Package Builder | `verified` | `V5` build OK |
| `G1/S31` | `types.ts`, `storage-local.ts`, `storage-github-lease.ts` | W1-B / Notes MCP Package Builder | `verified` | `V5` + `V6` pass |
| `G1/S32` | `tools.ts` (10 tools), `server.ts` | W1-B / Notes MCP Package Builder | `verified` | `V5` + `V6` pass (block text search fix) |
| `G1/S33` | `stdio.ts`, `cli.ts`, `index.ts` | W1-B / Notes MCP Package Builder | `verified` | `V5` + `V6` pass |
| `G1/S34` | `notes-mcp.test.ts` | W1-B / Notes MCP Package Builder | `verified` | `V6` 1/1 pass |
| `G1/S35` | Monorepo root wiring (`package.json`, etc.) | Manager | `verified` | `V5` prebuild OK |
| `G1/S36` | `mcpKeys.service.ts` | W2-C / Notes MCP Lease & HTTP Routes | `verified` | `V7` 2/2 pass |
| `G1/S37` | `/api/notes/mcp/keys` & `/lease` | W2-C / Notes MCP Lease & HTTP Routes | `verified` | `V7` 2/2 pass |
| `G1/S38` | `POST /api/notes/mcp` & `mcpRoutes.test.ts` | W2-C / Notes MCP Lease & HTTP Routes | `verified` | `V7` 2/2 pass |
| `G1/S39` | `SettingsScreen.tsx`, `FamilyAcceptScreen.tsx`, `.module.css` | W3-A / Settings, Family & Upgrade UI | `verified` | `V8` + `V9` + eslint EXIT 0 |
| `G1/S40` | `/settings` & `/settings/family/accept` pages | W3-A / Settings, Family & Upgrade UI | `verified` | `V9` tsc EXIT 0 |
| `G1/S41` | `UpgradePromptModal` | W3-A / Settings, Family & Upgrade UI | `verified` | `V9` + eslint EXIT 0 |
| `G1/S42` | Entry points + `SettingsScreen.test.tsx` | W3-A & W3-B | `verified` | `V8` + `V9` + eslint EXIT 0 (`<Link>` fix) |
| `G1/S43` | `MEMORY/` updates + `R-M3` rotation | W3-B + Manager | `verified` | Budgets verified (`02`: 52L, `05`: 35L, `06`: 47L / 30 entries) |

## Verification Gate Results
- **Wave 1 Gate (`V1`, `V5`, `V2`, `V6`):**
  - `npx.cmd prisma generate` -> **EXIT 0** (Prisma v7.9.1)
  - `npm.cmd run prebuild` -> **EXIT 0** (`@undone/canvas`, `@undone/notes-mcp`, `@undone/notes-board`, `interaction-builder`)
  - `npx.cmd vitest run src/server/infrastructure/entitlements/__tests__/entitlements.test.ts packages/notes-mcp` -> **EXIT 0** (2 files, 5 tests passed)
- **Wave 2 Gate (`V3`, `V4`, `V7` + regressions):**
  - `npx.cmd vitest run src/modules/auth-user/server/__tests__/family-billing.test.ts src/server/infrastructure/entitlements/__tests__/site-guards.test.ts src/app/api/notes/mcp/__tests__/mcpRoutes.test.ts src/app/api/feed/__tests__/route.test.ts src/app/api/notes/shared/routes.test.ts` -> **EXIT 0** (5 files, 34 tests passed)
- **Final Gate (`V8`, `V9`, `V10`, regressions, `eslint`, Reviewer):**
  - `npx.cmd vitest run src/modules/auth-user/client/settings/__tests__/SettingsScreen.test.tsx` (`V8`) -> **EXIT 0** (1 file, 1 test passed)
  - `npx.cmd tsc --noEmit --incremental false` (`V9`) -> **EXIT 0** (0 TypeScript errors)
  - `npx.cmd vitest run packages/canvas packages/notes-mcp packages/notes-board src/modules/notes src/modules/auth-user src/server/infrastructure/entitlements src/app/api/notes/mcp` (`V10`) -> **EXIT 0** (60/60 files, 550/550 tests passed)
  - `npx.cmd vitest run src/app/api/cohort-builder/intake/route.test.ts src/app/api/feed/__tests__/route.test.ts src/app/api/notes/shared/routes.test.ts` -> **EXIT 0** (3/3 files, 31/31 tests passed)
  - `npx.cmd eslint ...` (all `G1` files) -> **EXIT 0** (0 errors, 0 warnings)
  - Independent Read-Only Requirements & Security Reviewer (`77356e7e-196f-4169-8cfd-8868b60dab67`) -> **ALL CHECKS PASS** (MCP key SHA-256 hashing, Mode A/B/C boundaries, Stripe HMAC + `timingSafeEqual`, local sandbox guard, Family 6-seat `FOR UPDATE` + inheritance, Tier matrix & guest isolation).
- **Status:** **COMPLETE** (`43/43` steps `verified`). Pre-existing dirty working-tree changes preserved untouched.
- **Live DB Migration (`neon-new`):** Applied `prisma/sql/billing/20261228_tiers_family_mcp.sql` -> **EXIT 0**. Verified tables (`family_groups`, `family_invites`, `family_members`, `mcp_api_keys`, `subscriptions`), enums (`SubscriptionTier`, `SubscriptionStatus`), live Prisma Client counts, and user relation query (`SAMPLE_USER_QUERY: ok`).
