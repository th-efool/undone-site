# `@undone/notes-mcp`, Subscription Tiers (`Free` / `Pro` / `Pro+` / `Elite` / `Elite+`), Family Plans & Site-Wide Cost Protection — Implementation Handoff

> **Artifact type:** `IdiotHandOffGuide` (execution-ready implementation handoff; **do not** apply changes unless the user asks to execute).  
> **Destination:** `plans/notes-sync/2026-12-28-notes-mcp-tiers-family-handoff.md`

---

## Architecture & Cost Economics Blueprint

### 1. Why `@undone/notes-mcp` Costs Undone Almost `$0.00`
Exposing Notes via the **Model Context Protocol (MCP)** lets users connect **Claude Desktop, Claude Code, Antigravity, Cursor, Windsurf, or any MCP-compatible local/cloud agent** to organize notebooks, read/write Markdown, compose spatial `@undone/canvas` diagrams/flashcards/concept-maps, manage Kanban boards, and schedule study tasks.

**Cost isolation design:**
1. **Zero LLM token cost to Undone:** The user's own AI client runs and pays for all LLM inference. Undone never proxies LLM prompts for MCP.
2. **Mode A — Local Git / Directory (`--dir <path>` or `UNDONE_NOTES_DIR`):** `$0.00` server cost, `0 ms` server latency, works 100% offline against a local clone of the user's private `undone-notes` GitHub repository (`undone/manifest.json`, `undone/notebooks/*.json`, `undone/notes/*.json`, `undone/schedules/*.json`). Open-source MIT package `@undone/notes-mcp` runs directly on the user's machine.
3. **Mode B — 50-Minute GitHub Lease (`--key undone_mcp_...` or `UNDONE_MCP_KEY`, `Pro`+):** On startup and once every 50 minutes, the local `stdio` MCP server calls `POST /api/notes/mcp/lease` (~200-byte JSON response). Undone verifies the SHA-256 hashed MCP key + effective tier, mints a short-lived GitHub App installation token scoped to their `undone-notes` repo, and returns `{ token, repoFullName, defaultBranch, expiresAt }`. **100% of search, read, Markdown write, Canvas `Op[]` spatial synthesis, Kanban, and Task operations run on the user's CPU** directly against GitHub's Git Data API (`GET /git/trees`, `GET /git/blobs` cached in local memory by SHA, `POST /git/trees`, `POST /git/commits`, `PATCH /git/refs`), with automatic 3-way per-object canvas merge (`mergeCanvasDocs`) on HTTP `422` stale-head retries. The `/notes` browser UI automatically reconciles remote commits via `SyncCoordinator` + `mergeCanvasV2Note`.
4. **Mode C — Hosted Streamable HTTP JSON-RPC (`POST /api/notes/mcp`, `Elite` / `Elite+` only):** Stateless JSON-RPC 2.0 HTTP endpoint (`max 300 calls/hr`, `1 MiB` max request body, `Authorization: Bearer undone_mcp_...`) for cloud/web agents that cannot spawn local `stdio`. Strictly gated to `ELITE` / `ELITE_PLUS`.

```
+-----------------------+     stdio (JSON-RPC 2.0)      +-------------------------------+
| Claude / Antigravity  | <===========================> | @undone/notes-mcp (Local CPU) |
| / Cursor / Local LLM  |                               +---------------+---------------+
+-----------------------+                                               |
                                       +--------------------------------+--------------------------------+
                                       | Mode A (--dir)                 | Mode B (--key)                 |
                                       v                                v                                |
                           Local Git / Folder             POST /api/notes/mcp/lease (1x / 50 min)        |
                           ($0.00 / Offline)              -> GitHub Git Data API (Direct from user CPU)  |
                                                                                                         |
+-----------------------+   HTTPS JSON-RPC 2.0 (Mode C, Elite+)                                          |
| Cloud / Remote Agent  | =====================================> POST /api/notes/mcp (300/hr) ---------+
+-----------------------+
```

### 2. Six-Tier Entitlement & Family Inheritance Matrix

| Capability | `GUEST` (Anon / Shared Guest) | `FREE` (Signed-in) | `PRO` (`$9/mo`) & `PRO_PLUS` Family Member | `ELITE` (`$24/mo`) & `ELITE_PLUS` Family Member |
| :--- | :--- | :--- | :--- | :--- |
| **Family Seats (`+` Owner)** | `0` | `0` | `PRO`: `0` / `PRO_PLUS` (`$19/mo`): `6` seats | `ELITE`: `0` / `ELITE_PLUS` (`$45/mo`): `6` seats |
| **Cohort Intakes / 30d** | `0` | `2` | `20` | `100` |
| **Concurrent AI Runs** | `0` | `1` | `2` | `4` |
| **AI Model Turns / hr** | `0` | `30` | `180` | `600` |
| **Max PDF Upload / Daily** | `0` | `10 MiB` (`3`/day) | `25 MiB` (`25`/day) | `50 MiB` (`100`/day) |
| **YouTube Search / Lookup / hr** | `3` / `20` (by IP) | `10` / `60` | `60` / `400` | `200` / `1,200` |
| **GitHub Notes Sync** | Disabled (`403`) | `20` pub/hr, `1.5 MiB` | `120` pub/hr, `4 MiB` | `300` pub/hr, `4 MiB` |
| **Shared Notes (Active / Updates hr)** | `0` / `0` | `3` / `60` | `50` / `300` | `500` / `900` |
| **Notes MCP Keys / Lease / HTTP** | `0` / `0` / No | `0` (`--dir` CLI only) | `3` keys / `60` leases/hr / No HTTP | `10` keys / `180` leases/hr / **Hosted HTTP `300`/hr** |
| **Custom Study Rooms (Open / Cap / Day)** | `0` / `0` / `0` | `1` / `8` / `2` | `5` / `25` / `10` | `15` / `50` / `30` |
| **Chat File Upload (File / Day)** | `0` | `10 MB` / `25 MB` | `25 MB` / `250 MB` | `50 MB` / `1 GB` |
| **Feed / Register IP Protection** | `120` feed/hr, `10` reg/hr | `600` feed/hr | `1,200` feed/hr | `2,400` feed/hr |

- **Family inheritance rule:** Active members of a `PRO_PLUS` family inherit `PRO` benefits; active members of an `ELITE_PLUS` family inherit `ELITE` benefits. Effective benefit tier = `max(ownActiveSubscriptionBenefit, activeFamilyOwnerBenefit)`. Removing a member or canceling the family subscription immediately reverts members to their own tier (`FREE`) via `invalidateFamilyEntitlements`.

### 3. Five-Phase Execution Plan
- **Phase 1:** Postgres schema (`Subscription`, `FamilyGroup`, `FamilyMember`, `FamilyInvite`, `McpApiKey`), raw SQL migration `prisma/sql/billing/tiers-family-and-mcp.sql`, shared tier definitions (`src/shared/entitlements/`), cached entitlement resolver (`src/server/infrastructure/entitlements/resolver.ts`), and Stripe REST + HMAC webhook verifier (`stripe.ts`).
- **Phase 2:** Billing checkout/portal/webhook service (`billing.service.ts`), atomic Family seat & invite lifecycle (`family.service.ts`), and `/api/billing/*` + `/api/family/*` routes.
- **Phase 3:** Site-wide cost & abuse enforcement across cohort intake, AI turn budgets, PDF uploads, YouTube imports, GitHub publish, note sharing, study rooms, chat file uploads, feed IP rate limit, and registration IP rate limit.
- **Phase 4:** Standalone MIT `@undone/notes-mcp` package (10 tools, 3 resources, 4 prompts, 3 storage/transport modes, spatial layout composer), monorepo build/test wiring, `mcpKeys.service.ts`, and `/api/notes/mcp/{keys,lease,route}`.
- **Phase 5:** `/settings` (Plan & Billing, Family Plan, AI & Notes MCP snippets, Account & Quotas), `/settings/family/accept`, `UpgradePromptModal`, Profile/CommandPalette/GitHubModal entry points, UI tests, and `MEMORY/` updates.

---

## A. Execution contract

- **Requested outcome:** Implement `@undone/notes-mcp` (Local Directory, 50-min GitHub Lease, and Elite Hosted HTTP), `GUEST`/`FREE`/`PRO`/`PRO_PLUS`/`ELITE`/`ELITE_PLUS` tiers, `Pro+`/`Elite+` Family Plans (up to 6 seats), site-wide anonymous/guest/tier cost controls, and `/settings` + `/settings/family/accept` UI across 5 sequential phases.
- **Repository root:** `D:\ThisPC\Documents\Undone\undone-site`
- **OS & Shell:** Windows, **Windows PowerShell 5.1** (`powershell`). Do **not** use `&&` or `||` in PowerShell commands; run commands separately or use `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }`.
- **Observed baseline:**
  - Branch: `master`
  - Commit: `c0810c89155c4a9d34f8c1575ab889085a95a653`
  - Runtime: Node `>=24 <25`, npm
  - Existing dirty working-tree files at baseline must be preserved untouched unless a step explicitly modifies that file.
- **Readiness:** `READY`
- **Environment variables:**
  - Required in `production` for real Stripe checkout/webhooks: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_YEARLY`, `STRIPE_PRICE_PRO_PLUS_MONTHLY`, `STRIPE_PRICE_PRO_PLUS_YEARLY`, `STRIPE_PRICE_ELITE_MONTHLY`, `STRIPE_PRICE_ELITE_YEARLY`, `STRIPE_PRICE_ELITE_PLUS_MONTHLY`, `STRIPE_PRICE_ELITE_PLUS_YEARLY`.
  - When `NODE_ENV !== 'production'` and `STRIPE_SECRET_KEY` is unset, `billing.service.ts` supports deterministic local sandbox checkout/upgrade for end-to-end testing without external keys.
- **External side effects:** None (`git commit` / `git push` / `npm publish` are not run automatically).

### Operational sequence
1. Verify baseline (`git rev-parse HEAD`, `node -v`, `npm -v`) in `D:\ThisPC\Documents\Undone\undone-site`.
2. Apply Steps `S1` through `S44` in exact order (`Phase 1` -> `Phase 5`). Run `npx prisma generate` after `S2` and `npm run prebuild` after `S32`.
3. Run verification checks `V1` through `V12` and compare outputs to expected invariants.
4. Report changed files, check outputs, and any blockers.

### Failure / resume rules
- If any `Replace block` anchor does not match the target file **uniquely**, stop dependent steps and report the path and mismatch.
- If resuming partially, inspect postconditions from `S1` onward and resume at the first unapplied step.
- Do not modify files outside the manifest below.

---

## B. Requirements and acceptance map

| Req ID | Observable behavior | Implementing steps | Verification IDs |
| :--- | :--- | :--- | :--- |
| `R1` | Postgres schema + SQL migration define `Subscription`, `FamilyGroup`, `FamilyMember`, `FamilyInvite`, and `McpApiKey` with atomic constraints and indexes. | `S1`, `S2` | `V1` |
| `R2` | Shared pure tier catalog defines `GUEST`, `FREE`, `PRO`, `PRO_PLUS`, `ELITE`, `ELITE_PLUS` with pricing, seat limits, and exact numeric limits across every platform surface. | `S3`, `S4` | `V2` |
| `R3` | Server entitlement resolver computes `effectiveTier = max(own, activeFamilyOwner)`, handles guest/anonymous as `GUEST`, caches 30s (`5,000` entries), and invalidates on billing/family changes. | `S5`, `S6`, `S7` | `V2` |
| `R4` | Stripe REST client + HMAC-SHA256 webhook verifier + billing checkout/portal/webhook routes update `Subscription` idempotently (with local dev sandbox fallback when unconfigured). | `S6`, `S8`, `S10`–`S13` | `V3` |
| `R5` | Family Plan service + routes enforce `PRO_PLUS`/`ELITE_PLUS` owner check, max `6` seats under `SELECT ... FOR UPDATE`, token hashing, accept/leave/remove, and instant benefit inheritance/revocation. | `S9`, `S14`–`S18` | `V3` |
| `R6` | Cohort intake, AI concurrency/hourly turns, and PDF uploads enforce `GUEST`/`FREE`/`PRO`/`ELITE` limits with structured `403`/`413`/`429` JSON codes (`GUEST_RESTRICTED`, `TIER_QUOTA_EXCEEDED`, `UPGRADE_REQUIRED`). | `S19`–`S21` | `V4` |
| `R7` | YouTube search/lookup, GitHub publish (frequency + payload cap), Shared Notes (active count + hourly updates + guest block), Study Rooms (creation + capacity), Chat file uploads, Feed IP throttle, and Registration IP throttle enforce tier limits. | `S22`–`S29` | `V4` |
| `R8` | Standalone MIT `@undone/notes-mcp` package implements JSON-RPC 2.0 `stdio` + stateless HTTP handler with 10 tools, 3 resources, 4 prompts, and zero external runtime deps beyond workspace core + `zod`. | `S30`–`S34` | `V5`, `V6`, `V7` |
| `R9` | `@undone/notes-mcp` supports offline Local Directory (`--dir`), 50-minute GitHub Lease (`--key` -> GitHub Git Data API + 3-way `mergeCanvasDocs`), and Hosted HTTP (`ELITE`+). | `S31`, `S32`, `S33`, `S38`, `S39` | `V6`, `V7`, `V8` |
| `R10` | `compose_canvas_layout` compiles `mindmap`, `flowchart`, `flashcard_deck`, `study_board`, and `auto_tidy_grid` into non-overlapping `@undone/canvas` `Op[]` placed cleanly next to existing content. | `S32` | `V7` |
| `R11` | MCP key management (`POST/GET/DELETE /api/notes/mcp/keys`) stores only SHA-256 hashes, returns plaintext secret once, and enforces `PRO`=3 / `ELITE`=10 keys. | `S36`, `S37` | `V8` |
| `R12` | Monorepo `package.json`, `tsconfig.json`, `vitest.config.mts`, and `scripts/dev.mjs` build and resolve `@undone/notes-mcp`. | `S35` | `V5`, `V6`, `V11` |
| `R13` | `/settings` (Plan & Billing, Family Plan, AI & Notes MCP snippets, Account & Quotas) and `/settings/family/accept` render cleanly for Guest, Free, Pro, Pro+, Elite, and Elite+ states. | `S40`, `S41`, `S42` | `V9`, `V10` |
| `R14` | `ProfilePill`, `CommandPalette`, `ProfilePage`, `ConnectGitHubModal`, and reusable `UpgradePromptModal` wire users cleanly to `/settings` and tier upgrades. | `S42`, `S43` | `V9`, `V10` |
| `R15` | Memory files (`MEMORY/02`, `04`, `05`, `06`, `archive/CHANGELOG_ARCHIVE.md`, `src/modules/notes/MEMORY.md`) updated within line budgets. | `S44` | `V12` |

---

## C. File-change manifest

| Path | Op | Step | Phase |
| :--- | :--- | :--- | :--- |
| `prisma/schema.prisma` | Modify | `S1` | 1 |
| `prisma/sql/billing/tiers-family-and-mcp.sql` | Create | `S2` | 1 |
| `src/shared/entitlements/tiers.ts` | Create | `S3` | 1 |
| `src/shared/entitlements/index.ts` | Create | `S4` | 1 |
| `src/server/infrastructure/entitlements/resolver.ts` | Create | `S5` | 1 |
| `src/server/infrastructure/entitlements/stripe.ts` | Create | `S6` | 1 |
| `src/server/infrastructure/entitlements/__tests__/entitlements.test.ts` | Create | `S7` | 1 |
| `src/modules/auth-user/server/billing/billing.service.ts` | Create | `S8` | 2 |
| `src/modules/auth-user/server/family/family.service.ts` | Create | `S9` | 2 |
| `src/app/api/billing/status/route.ts` | Create | `S10` | 2 |
| `src/app/api/billing/checkout/route.ts` | Create | `S11` | 2 |
| `src/app/api/billing/portal/route.ts` | Create | `S12` | 2 |
| `src/app/api/billing/webhook/route.ts` | Create | `S13` | 2 |
| `src/app/api/family/route.ts` | Create | `S14` | 2 |
| `src/app/api/family/invites/route.ts` | Create | `S15` | 2 |
| `src/app/api/family/accept/route.ts` | Create | `S16` | 2 |
| `src/app/api/family/members/[userId]/route.ts` | Create | `S17` | 2 |
| `src/modules/auth-user/server/__tests__/family-billing.test.ts` | Create | `S18` | 2 |
| `src/app/api/cohort-builder/intake/route.ts` | Modify | `S19` | 3 |
| `src/modules/cohort-builder/server/cohort-builder/budget-policy.ts` | Modify | `S20` | 3 |
| `src/app/api/cohort-builder/workspaces/[workspaceId]/pdf/route.ts` | Modify | `S21` | 3 |
| `src/app/api/import/limit.ts` | Modify | `S22` | 3 |
| `src/app/api/personal-workspace/github/publish/route.ts` | Modify | `S23` | 3 |
| `src/modules/notes/server/sharing/sharing.ts` | Modify | `S24` | 3 |
| `src/app/api/notes/shared/respond.ts` | Modify | `S25` | 3 |
| `src/modules/studyroom/server/studyroom/studyroom.policy.ts` | Modify | `S26` | 3 |
| `src/modules/studyroom/server/studyroom/room-management.service.ts` | Modify | `S27` | 3 |
| `src/modules/messaging/server/chat/files.ts` | Modify | `S28` | 3 |
| `src/app/api/auth/register/route.ts` | Modify | `S29` | 3 |
| `src/app/api/feed/route.ts` | Modify | `S29` | 3 |
| `src/server/infrastructure/entitlements/__tests__/site-guards.test.ts` | Create | `S29` | 3 |
| `packages/notes-mcp/{package.json,tsconfig.json,tsconfig.build.json,LICENSE,README.md}` | Create | `S30` | 4 |
| `packages/notes-mcp/src/storage/{types.ts,localDirStorage.ts,githubLeaseStorage.ts}` | Create | `S31` | 4 |
| `packages/notes-mcp/src/canvas/spatialComposer.ts` | Create | `S32` | 4 |
| `packages/notes-mcp/src/tools/index.ts` | Create | `S32` | 4 |
| `packages/notes-mcp/src/protocol/jsonRpcServer.ts` | Create | `S33` | 4 |
| `packages/notes-mcp/src/{index.ts,cli.ts}` | Create | `S33` | 4 |
| `packages/notes-mcp/src/__tests__/notesMcp.test.ts` | Create | `S34` | 4 |
| `package.json`, `tsconfig.json`, `vitest.config.mts`, `scripts/dev.mjs`, `package-lock.json` | Modify | `S35` | 4 |
| `src/modules/notes/server/mcp/mcpKeys.service.ts` | Create | `S36` | 4 |
| `src/app/api/notes/mcp/{keys/route.ts,lease/route.ts,route.ts}` | Create | `S37` | 4 |
| `src/app/api/notes/mcp/__tests__/mcpRoutes.test.ts` | Create | `S38` | 4 |
| `src/modules/auth-user/client/settings/{SettingsScreen.module.css,SettingsScreen.tsx,FamilyAcceptScreen.tsx}` | Create | `S40` | 5 |
| `src/app/(dashboard)/settings/{page.tsx,family/accept/page.tsx}` | Create | `S41` | 5 |
| `src/client/components/global/UpgradePromptModal/{UpgradePromptModal.module.css,UpgradePromptModal.tsx}` | Create | `S42` | 5 |
| `src/client/components/global/Sidebar/ProfilePill.tsx` | Modify | `S43` | 5 |
| `src/client/components/global/CommandPalette/CommandPalette.tsx` | Modify | `S43` | 5 |
| `src/modules/social/client/people/ProfilePage.tsx` | Modify | `S43` | 5 |
| `src/modules/notes/client/personal-workspace/ui/connect-github-modal.tsx` | Modify | `S43` | 5 |
| `src/modules/auth-user/client/settings/__tests__/SettingsScreen.test.tsx` | Create | `S43` | 5 |
| `MEMORY/{02_ARCHITECTURE.md,04_API_CACHING_AND_PERF.md,05_BUILD_TEST_AND_GOTCHAS.md,06_STATUS_AND_CHANGELOG.md,archive/CHANGELOG_ARCHIVE.md}`, `src/modules/notes/MEMORY.md` | Modify | `S44` | 5 |

---

## D. Ordered implementation steps

## Phase 1 — Database Schema, Tier Matrix & Cached Entitlements

### S1 — Add `Subscription`, `FamilyGroup`, `FamilyMember`, `FamilyInvite`, and `McpApiKey` to `prisma/schema.prisma`
- **Prerequisites:** Baseline verified.
- **Target:** `prisma/schema.prisma`
- **Action:** Replace block (2 edits in `prisma/schema.prisma`).

Original block 1:
```prisma
  roomsGoing       RoomGoing[]
  sharedNotes      SharedNote[]
  savedNotes       SharedNoteSave[]

  @@map("users")
}
```

Replacement block 1:
```prisma
  roomsGoing       RoomGoing[]
  sharedNotes      SharedNote[]
  savedNotes       SharedNoteSave[]
  subscription     Subscription?
  ownedFamily      FamilyGroup?      @relation("FamilyOwner")
  familyMembership FamilyMember?
  mcpApiKeys       McpApiKey[]

  @@map("users")
}
```

Original block 2:
```prisma
  together   Together  @relation(fields: [togetherId], references: [id], onDelete: Cascade)
  user       User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([togetherId, userId])
  @@index([userId, joinedAt])
  @@map("together_seats")
}
```

Replacement block 2:
```prisma
  together   Together  @relation(fields: [togetherId], references: [id], onDelete: Cascade)
  user       User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@id([togetherId, userId])
  @@index([userId, joinedAt])
  @@map("together_seats")
}

// ─────────────────────────────────────────────────────────────────
//  SUBSCRIPTION TIERS, FAMILY PLANS & NOTES MCP KEYS
// ─────────────────────────────────────────────────────────────────
enum SubscriptionTier {
  FREE
  PRO
  PRO_PLUS
  ELITE
  ELITE_PLUS
}

enum SubscriptionStatus {
  ACTIVE
  TRIALING
  PAST_DUE
  CANCELED
  INACTIVE
}

model Subscription {
  id                   String             @id @default(cuid())
  userId               String             @unique
  tier                 SubscriptionTier   @default(FREE)
  status               SubscriptionStatus @default(INACTIVE)
  billingCycle         String             @default("monthly")
  stripeCustomerId     String?            @unique
  stripeSubscriptionId String?            @unique
  currentPeriodEnd     DateTime?
  cancelAtPeriodEnd    Boolean            @default(false)
  createdAt            DateTime           @default(now())
  updatedAt            DateTime           @updatedAt

  user                 User               @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([status, currentPeriodEnd])
  @@map("subscriptions")
}

model FamilyGroup {
  id        String         @id @default(cuid())
  ownerId   String         @unique
  name      String         @default("Family Plan")
  maxSeats  Int            @default(6)
  createdAt DateTime       @default(now())
  updatedAt DateTime       @updatedAt

  owner     User           @relation("FamilyOwner", fields: [ownerId], references: [id], onDelete: Cascade)
  members   FamilyMember[]
  invites   FamilyInvite[]

  @@map("family_groups")
}

model FamilyMember {
  id        String      @id @default(cuid())
  familyId  String
  userId    String      @unique
  role      String      @default("MEMBER")
  joinedAt  DateTime    @default(now())

  family    FamilyGroup @relation(fields: [familyId], references: [id], onDelete: Cascade)
  user      User        @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([familyId])
  @@map("family_members")
}

model FamilyInvite {
  id        String      @id @default(cuid())
  familyId  String
  email     String
  tokenHash String      @unique
  expiresAt DateTime
  revokedAt DateTime?
  usedAt    DateTime?
  usedById  String?
  createdAt DateTime    @default(now())

  family    FamilyGroup @relation(fields: [familyId], references: [id], onDelete: Cascade)

  @@index([familyId, email])
  @@index([expiresAt])
  @@map("family_invites")
}

model McpApiKey {
  id         String    @id @default(cuid())
  userId     String
  name       String
  keyPrefix  String
  keyHash    String    @unique
  scopes     String[]  @default(["notes:read", "notes:write"])
  lastUsedAt DateTime?
  revokedAt  DateTime?
  createdAt  DateTime  @default(now())

  user       User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, revokedAt])
  @@map("mcp_api_keys")
}
```
- **Postcondition:** `npx prisma generate` succeeds (run after `S2`).

---

### S2 — Create SQL migration `prisma/sql/billing/tiers-family-and-mcp.sql`
- **Prerequisites:** `S1`. Target must not exist.
- **Target:** `prisma/sql/billing/tiers-family-and-mcp.sql`
- **Action:** Create.

```sql
-- Idempotent migration for Subscription Tiers, Family Plans, and Notes MCP Keys.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'SubscriptionTier') THEN
    CREATE TYPE "SubscriptionTier" AS ENUM ('FREE', 'PRO', 'PRO_PLUS', 'ELITE', 'ELITE_PLUS');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'SubscriptionStatus') THEN
    CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'TRIALING', 'PAST_DUE', 'CANCELED', 'INACTIVE');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "subscriptions" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tier" "SubscriptionTier" NOT NULL DEFAULT 'FREE',
  "status" "SubscriptionStatus" NOT NULL DEFAULT 'INACTIVE',
  "billingCycle" TEXT NOT NULL DEFAULT 'monthly',
  "stripeCustomerId" TEXT,
  "stripeSubscriptionId" TEXT,
  "currentPeriodEnd" TIMESTAMP(3),
  "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "subscriptions_userId_key" ON "subscriptions"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "subscriptions_stripeCustomerId_key" ON "subscriptions"("stripeCustomerId");
CREATE UNIQUE INDEX IF NOT EXISTS "subscriptions_stripeSubscriptionId_key" ON "subscriptions"("stripeSubscriptionId");
CREATE INDEX IF NOT EXISTS "subscriptions_status_currentPeriodEnd_idx" ON "subscriptions"("status", "currentPeriodEnd");

CREATE TABLE IF NOT EXISTS "family_groups" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "name" TEXT NOT NULL DEFAULT 'Family Plan',
  "maxSeats" INTEGER NOT NULL DEFAULT 6,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "family_groups_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "family_groups_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "family_groups_ownerId_key" ON "family_groups"("ownerId");

CREATE TABLE IF NOT EXISTS "family_members" (
  "id" TEXT NOT NULL,
  "familyId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'MEMBER',
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "family_members_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "family_members_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "family_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "family_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "family_members_userId_key" ON "family_members"("userId");
CREATE INDEX IF NOT EXISTS "family_members_familyId_idx" ON "family_members"("familyId");

CREATE TABLE IF NOT EXISTS "family_invites" (
  "id" TEXT NOT NULL,
  "familyId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "usedAt" TIMESTAMP(3),
  "usedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "family_invites_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "family_invites_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "family_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "family_invites_tokenHash_key" ON "family_invites"("tokenHash");
CREATE INDEX IF NOT EXISTS "family_invites_familyId_email_idx" ON "family_invites"("familyId", "email");
CREATE INDEX IF NOT EXISTS "family_invites_expiresAt_idx" ON "family_invites"("expiresAt");

CREATE TABLE IF NOT EXISTS "mcp_api_keys" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "keyPrefix" TEXT NOT NULL,
  "keyHash" TEXT NOT NULL,
  "scopes" TEXT[] NOT NULL DEFAULT ARRAY['notes:read', 'notes:write']::TEXT[],
  "lastUsedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mcp_api_keys_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mcp_api_keys_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "mcp_api_keys_keyHash_key" ON "mcp_api_keys"("keyHash");
CREATE INDEX IF NOT EXISTS "mcp_api_keys_userId_revokedAt_idx" ON "mcp_api_keys"("userId", "revokedAt");
```

---

### S3 — Create `src/shared/entitlements/tiers.ts`
- **Prerequisites:** None. Target must not exist.
- **Target:** `src/shared/entitlements/tiers.ts`
- **Action:** Create.

```ts
export type PlanTier = 'FREE' | 'PRO' | 'PRO_PLUS' | 'ELITE' | 'ELITE_PLUS';
export type EffectiveTier = 'GUEST' | PlanTier;
export type PaidTier = Exclude<PlanTier, 'FREE'>;
export type BillingCycle = 'monthly' | 'yearly';

export interface TierLimits {
  tier: EffectiveTier;
  label: string;
  tagline: string;
  monthlyPriceUsd: number;
  yearlyPriceUsd: number;
  isFamilyPlan: boolean;
  maxFamilySeats: number;
  /** Benefit rank used to compare inherited vs owned benefits (PRO_PLUS -> PRO rank, ELITE_PLUS -> ELITE rank). */
  benefitRank: number;
  cohortIntakesPer30Days: number;
  maxConcurrentAiRuns: number;
  aiTurnsPerHour: number;
  maxPdfBytes: number;
  pdfUploadsPerDay: number;
  youtubeSearchesPerHour: number;
  youtubeLookupsPerHour: number;
  githubSyncAllowed: boolean;
  githubPublishesPerHour: number;
  maxGithubPublishBytes: number;
  maxSharedNotes: number;
  shareContentUpdatesPerHour: number;
  mcpCloudAllowed: boolean;
  mcpMaxKeys: number;
  mcpLeasesPerHour: number;
  mcpHostedHttpAllowed: boolean;
  mcpHostedHttpCallsPerHour: number;
  studyRoomMaxOpenStandalone: number;
  studyRoomMaxCapacity: number;
  studyRoomCreationsPerDay: number;
  chatMaxFileBytes: number;
  chatDailyFileBytes: number;
  feedRequestsPerHour: number;
  registerPerIpPerHour: number;
}

const MIB = 1024 * 1024;
const MB = 1_000_000;

export const TIER_LIMITS: Record<EffectiveTier, TierLimits> = {
  GUEST: {
    tier: 'GUEST',
    label: 'Guest',
    tagline: 'Preview learning paths and public notes',
    monthlyPriceUsd: 0,
    yearlyPriceUsd: 0,
    isFamilyPlan: false,
    maxFamilySeats: 0,
    benefitRank: 0,
    cohortIntakesPer30Days: 0,
    maxConcurrentAiRuns: 0,
    aiTurnsPerHour: 0,
    maxPdfBytes: 0,
    pdfUploadsPerDay: 0,
    youtubeSearchesPerHour: 3,
    youtubeLookupsPerHour: 20,
    githubSyncAllowed: false,
    githubPublishesPerHour: 0,
    maxGithubPublishBytes: 0,
    maxSharedNotes: 0,
    shareContentUpdatesPerHour: 0,
    mcpCloudAllowed: false,
    mcpMaxKeys: 0,
    mcpLeasesPerHour: 0,
    mcpHostedHttpAllowed: false,
    mcpHostedHttpCallsPerHour: 0,
    studyRoomMaxOpenStandalone: 0,
    studyRoomMaxCapacity: 0,
    studyRoomCreationsPerDay: 0,
    chatMaxFileBytes: 0,
    chatDailyFileBytes: 0,
    feedRequestsPerHour: 120,
    registerPerIpPerHour: 10,
  },
  FREE: {
    tier: 'FREE',
    label: 'Free',
    tagline: 'Local-first notes, canvas, and starter AI learning',
    monthlyPriceUsd: 0,
    yearlyPriceUsd: 0,
    isFamilyPlan: false,
    maxFamilySeats: 0,
    benefitRank: 1,
    cohortIntakesPer30Days: 2,
    maxConcurrentAiRuns: 1,
    aiTurnsPerHour: 30,
    maxPdfBytes: 10 * MIB,
    pdfUploadsPerDay: 3,
    youtubeSearchesPerHour: 10,
    youtubeLookupsPerHour: 60,
    githubSyncAllowed: true,
    githubPublishesPerHour: 20,
    maxGithubPublishBytes: Math.floor(1.5 * MIB),
    maxSharedNotes: 3,
    shareContentUpdatesPerHour: 60,
    mcpCloudAllowed: false,
    mcpMaxKeys: 0,
    mcpLeasesPerHour: 0,
    mcpHostedHttpAllowed: false,
    mcpHostedHttpCallsPerHour: 0,
    studyRoomMaxOpenStandalone: 1,
    studyRoomMaxCapacity: 8,
    studyRoomCreationsPerDay: 2,
    chatMaxFileBytes: 10 * MB,
    chatDailyFileBytes: 25 * MB,
    feedRequestsPerHour: 600,
    registerPerIpPerHour: 20,
  },
  PRO: {
    tier: 'PRO',
    label: 'Pro',
    tagline: 'Notes MCP for your local AI agents, larger uploads, higher quotas',
    monthlyPriceUsd: 9,
    yearlyPriceUsd: 84,
    isFamilyPlan: false,
    maxFamilySeats: 0,
    benefitRank: 2,
    cohortIntakesPer30Days: 20,
    maxConcurrentAiRuns: 2,
    aiTurnsPerHour: 180,
    maxPdfBytes: 25 * MIB,
    pdfUploadsPerDay: 25,
    youtubeSearchesPerHour: 60,
    youtubeLookupsPerHour: 400,
    githubSyncAllowed: true,
    githubPublishesPerHour: 120,
    maxGithubPublishBytes: 4 * MIB,
    maxSharedNotes: 50,
    shareContentUpdatesPerHour: 300,
    mcpCloudAllowed: true,
    mcpMaxKeys: 3,
    mcpLeasesPerHour: 60,
    mcpHostedHttpAllowed: false,
    mcpHostedHttpCallsPerHour: 0,
    studyRoomMaxOpenStandalone: 5,
    studyRoomMaxCapacity: 25,
    studyRoomCreationsPerDay: 10,
    chatMaxFileBytes: 25 * MB,
    chatDailyFileBytes: 250 * MB,
    feedRequestsPerHour: 1200,
    registerPerIpPerHour: 40,
  },
  PRO_PLUS: {
    tier: 'PRO_PLUS',
    label: 'Pro+ Family',
    tagline: 'Pro benefits for up to 6 people with shared family billing',
    monthlyPriceUsd: 19,
    yearlyPriceUsd: 180,
    isFamilyPlan: true,
    maxFamilySeats: 6,
    benefitRank: 2,
    cohortIntakesPer30Days: 20,
    maxConcurrentAiRuns: 2,
    aiTurnsPerHour: 180,
    maxPdfBytes: 25 * MIB,
    pdfUploadsPerDay: 25,
    youtubeSearchesPerHour: 60,
    youtubeLookupsPerHour: 400,
    githubSyncAllowed: true,
    githubPublishesPerHour: 120,
    maxGithubPublishBytes: 4 * MIB,
    maxSharedNotes: 50,
    shareContentUpdatesPerHour: 300,
    mcpCloudAllowed: true,
    mcpMaxKeys: 3,
    mcpLeasesPerHour: 60,
    mcpHostedHttpAllowed: false,
    mcpHostedHttpCallsPerHour: 0,
    studyRoomMaxOpenStandalone: 5,
    studyRoomMaxCapacity: 25,
    studyRoomCreationsPerDay: 10,
    chatMaxFileBytes: 25 * MB,
    chatDailyFileBytes: 250 * MB,
    feedRequestsPerHour: 1200,
    registerPerIpPerHour: 40,
  },
  ELITE: {
    tier: 'ELITE',
    label: 'Elite',
    tagline: 'Hosted Remote HTTP MCP, maximum AI throughput, and priority study rooms',
    monthlyPriceUsd: 24,
    yearlyPriceUsd: 228,
    isFamilyPlan: false,
    maxFamilySeats: 0,
    benefitRank: 3,
    cohortIntakesPer30Days: 100,
    maxConcurrentAiRuns: 4,
    aiTurnsPerHour: 600,
    maxPdfBytes: 50 * MIB,
    pdfUploadsPerDay: 100,
    youtubeSearchesPerHour: 200,
    youtubeLookupsPerHour: 1200,
    githubSyncAllowed: true,
    githubPublishesPerHour: 300,
    maxGithubPublishBytes: 4 * MIB,
    maxSharedNotes: 500,
    shareContentUpdatesPerHour: 900,
    mcpCloudAllowed: true,
    mcpMaxKeys: 10,
    mcpLeasesPerHour: 180,
    mcpHostedHttpAllowed: true,
    mcpHostedHttpCallsPerHour: 300,
    studyRoomMaxOpenStandalone: 15,
    studyRoomMaxCapacity: 50,
    studyRoomCreationsPerDay: 30,
    chatMaxFileBytes: 50 * MB,
    chatDailyFileBytes: 1000 * MB,
    feedRequestsPerHour: 2400,
    registerPerIpPerHour: 60,
  },
  ELITE_PLUS: {
    tier: 'ELITE_PLUS',
    label: 'Elite+ Family',
    tagline: 'Elite benefits & Hosted HTTP MCP for up to 6 people',
    monthlyPriceUsd: 45,
    yearlyPriceUsd: 432,
    isFamilyPlan: true,
    maxFamilySeats: 6,
    benefitRank: 3,
    cohortIntakesPer30Days: 100,
    maxConcurrentAiRuns: 4,
    aiTurnsPerHour: 600,
    maxPdfBytes: 50 * MIB,
    pdfUploadsPerDay: 100,
    youtubeSearchesPerHour: 200,
    youtubeLookupsPerHour: 1200,
    githubSyncAllowed: true,
    githubPublishesPerHour: 300,
    maxGithubPublishBytes: 4 * MIB,
    maxSharedNotes: 500,
    shareContentUpdatesPerHour: 900,
    mcpCloudAllowed: true,
    mcpMaxKeys: 10,
    mcpLeasesPerHour: 180,
    mcpHostedHttpAllowed: true,
    mcpHostedHttpCallsPerHour: 300,
    studyRoomMaxOpenStandalone: 15,
    studyRoomMaxCapacity: 50,
    studyRoomCreationsPerDay: 30,
    chatMaxFileBytes: 50 * MB,
    chatDailyFileBytes: 1000 * MB,
    feedRequestsPerHour: 2400,
    registerPerIpPerHour: 60,
  },
};

export const PLAN_CATALOG_ORDER: PlanTier[] = ['FREE', 'PRO', 'PRO_PLUS', 'ELITE', 'ELITE_PLUS'];

export function isPlanTier(value: unknown): value is PlanTier {
  return value === 'FREE' || value === 'PRO' || value === 'PRO_PLUS' || value === 'ELITE' || value === 'ELITE_PLUS';
}

export function isPaidTier(value: unknown): value is PaidTier {
  return value === 'PRO' || value === 'PRO_PLUS' || value === 'ELITE' || value === 'ELITE_PLUS';
}

export function isFamilyPlanTier(tier: EffectiveTier): boolean {
  return tier === 'PRO_PLUS' || tier === 'ELITE_PLUS';
}

/** Maps a family plan tier to the individual benefit tier inherited by family members. */
export function inheritedMemberBenefitTier(ownerTier: EffectiveTier): EffectiveTier {
  if (ownerTier === 'ELITE_PLUS') return 'ELITE';
  if (ownerTier === 'PRO_PLUS') return 'PRO';
  return 'FREE';
}

export function pickHigherBenefitTier(a: EffectiveTier, b: EffectiveTier): EffectiveTier {
  return TIER_LIMITS[a].benefitRank >= TIER_LIMITS[b].benefitRank ? a : b;
}

export function getTierLimits(tier: EffectiveTier): TierLimits {
  return TIER_LIMITS[tier];
}
```

---

### S4 — Create `src/shared/entitlements/index.ts`
- **Prerequisites:** `S3`. Target must not exist.
- **Target:** `src/shared/entitlements/index.ts`
- **Action:** Create.

```ts
export * from './tiers';
```

---

### S5 — Create `src/server/infrastructure/entitlements/resolver.ts`
- **Prerequisites:** `S1`, `S3`, `S4`. Target must not exist.
- **Target:** `src/server/infrastructure/entitlements/resolver.ts`
- **Action:** Create.

```ts
import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { BoundedMemoryCache } from '@/src/server/infrastructure/cache/boundedMemoryCache';
import {
  getTierLimits,
  inheritedMemberBenefitTier,
  pickHigherBenefitTier,
  type EffectiveTier,
  type PlanTier,
  type TierLimits,
} from '@/src/shared/entitlements';

export interface ResolvedEntitlements {
  userId: string | null;
  guest: boolean;
  ownTier: EffectiveTier;
  inheritedFromFamilyTier: EffectiveTier | null;
  effectiveTier: EffectiveTier;
  limits: TierLimits;
  familyId: string | null;
  isFamilyOwner: boolean;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
}

const ENTITLEMENT_TTL_MS = 30_000;
const entitlementCache = new BoundedMemoryCache<string, ResolvedEntitlements>(5000, ENTITLEMENT_TTL_MS);

function isSubscriptionCurrentlyActive(sub: { status: string; currentPeriodEnd: Date | null } | null | undefined): boolean {
  if (!sub) return false;
  if (sub.status !== 'ACTIVE' && sub.status !== 'TRIALING') return false;
  if (sub.currentPeriodEnd && sub.currentPeriodEnd.getTime() < Date.now()) return false;
  return true;
}

export function invalidateUserEntitlements(userId: string): void {
  entitlementCache.delete(userId);
}

export async function invalidateFamilyEntitlements(familyId: string): Promise<void> {
  try {
    const family = await prisma.familyGroup.findUnique({
      where: { id: familyId },
      select: { ownerId: true, members: { select: { userId: true } } },
    });
    if (!family) return;
    entitlementCache.delete(family.ownerId);
    for (const m of family.members) entitlementCache.delete(m.userId);
  } catch {
    entitlementCache.clear();
  }
}

export function clearEntitlementCacheForTests(): void {
  entitlementCache.clear();
}

export function guestEntitlements(): ResolvedEntitlements {
  return {
    userId: null,
    guest: true,
    ownTier: 'GUEST',
    inheritedFromFamilyTier: null,
    effectiveTier: 'GUEST',
    limits: getTierLimits('GUEST'),
    familyId: null,
    isFamilyOwner: false,
    subscriptionStatus: 'INACTIVE',
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
  };
}

export async function resolveEntitlementsForUserId(userId: string | null | undefined): Promise<ResolvedEntitlements> {
  if (!userId) return guestEntitlements();

  const cached = entitlementCache.get(userId);
  if (cached) return cached;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      subscription: true,
      ownedFamily: { select: { id: true } },
      familyMembership: {
        select: {
          familyId: true,
          family: {
            select: {
              id: true,
              ownerId: true,
              owner: { select: { subscription: true } },
            },
          },
        },
      },
    },
  });

  if (!user || isSharedGuestAccount(user)) {
    return guestEntitlements();
  }

  const ownSub = user.subscription;
  const ownActive = isSubscriptionCurrentlyActive(ownSub);
  const ownTier: PlanTier = ownActive && ownSub ? (ownSub.tier as PlanTier) : 'FREE';

  let inheritedTier: EffectiveTier | null = null;
  let familyId: string | null = user.ownedFamily?.id ?? null;
  const isFamilyOwner = Boolean(user.ownedFamily);

  if (user.familyMembership?.family) {
    familyId = user.familyMembership.family.id;
    const ownerSub = user.familyMembership.family.owner?.subscription;
    if (isSubscriptionCurrentlyActive(ownerSub) && ownerSub) {
      const candidate = inheritedMemberBenefitTier(ownerSub.tier as PlanTier);
      if (candidate !== 'FREE') inheritedTier = candidate;
    }
  }

  const effectiveTier = inheritedTier ? pickHigherBenefitTier(ownTier, inheritedTier) : ownTier;

  const resolved: ResolvedEntitlements = {
    userId: user.id,
    guest: false,
    ownTier,
    inheritedFromFamilyTier: inheritedTier,
    effectiveTier,
    limits: getTierLimits(effectiveTier),
    familyId,
    isFamilyOwner,
    subscriptionStatus: ownSub?.status ?? 'INACTIVE',
    currentPeriodEnd: ownSub?.currentPeriodEnd ? ownSub.currentPeriodEnd.toISOString() : null,
    cancelAtPeriodEnd: ownSub?.cancelAtPeriodEnd ?? false,
  };

  entitlementCache.set(user.id, resolved);
  return resolved;
}

export class EntitlementDeniedError extends Error {
  constructor(
    public readonly code: 'GUEST_RESTRICTED' | 'TIER_QUOTA_EXCEEDED' | 'UPGRADE_REQUIRED',
    message: string,
    public readonly status: 403 | 413 | 429 = 403,
    public readonly requiredTier?: EffectiveTier,
  ) {
    super(message);
    this.name = 'EntitlementDeniedError';
  }

  toResponse(): Response {
    return Response.json(
      {
        error: this.message,
        code: this.code,
        ...(this.requiredTier ? { requiredTier: this.requiredTier, upgradeUrl: '/settings?tab=billing' } : {}),
      },
      { status: this.status, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
}
```

---

### S6 — Create `src/server/infrastructure/entitlements/stripe.ts`
- **Prerequisites:** `S3`. Target must not exist.
- **Target:** `src/server/infrastructure/entitlements/stripe.ts`
- **Action:** Create.

```ts
import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { BillingCycle, PaidTier } from '@/src/shared/entitlements';

const PRICE_ENV_MAP: Record<PaidTier, Record<BillingCycle, string>> = {
  PRO: { monthly: 'STRIPE_PRICE_PRO_MONTHLY', yearly: 'STRIPE_PRICE_PRO_YEARLY' },
  PRO_PLUS: { monthly: 'STRIPE_PRICE_PRO_PLUS_MONTHLY', yearly: 'STRIPE_PRICE_PRO_PLUS_YEARLY' },
  ELITE: { monthly: 'STRIPE_PRICE_ELITE_MONTHLY', yearly: 'STRIPE_PRICE_ELITE_YEARLY' },
  ELITE_PLUS: { monthly: 'STRIPE_PRICE_ELITE_PLUS_MONTHLY', yearly: 'STRIPE_PRICE_ELITE_PLUS_YEARLY' },
};

export function isStripeConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_SECRET_KEY.trim().length > 0);
}

export function getStripePriceId(tier: PaidTier, cycle: BillingCycle, env: NodeJS.ProcessEnv = process.env): string | null {
  const key = PRICE_ENV_MAP[tier][cycle];
  const val = env[key]?.trim();
  return val && val.length > 0 ? val : null;
}

export function tierFromStripePriceId(priceId: string, env: NodeJS.ProcessEnv = process.env): { tier: PaidTier; cycle: BillingCycle } | null {
  for (const tier of Object.keys(PRICE_ENV_MAP) as PaidTier[]) {
    for (const cycle of ['monthly', 'yearly'] as const) {
      if (env[PRICE_ENV_MAP[tier][cycle]]?.trim() === priceId) {
        return { tier, cycle };
      }
    }
  }
  return null;
}

export async function stripeFormRequest<T = Record<string, unknown>>(
  path: string,
  params: Record<string, string>,
  secretKey = process.env.STRIPE_SECRET_KEY ?? '',
): Promise<T> {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(params).toString(),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) {
    throw new Error(data?.error?.message || `Stripe API error (${res.status})`);
  }
  return data;
}

/** Verifies Stripe `Stripe-Signature` header (`t=...,v1=...`) within a 5-minute tolerance. */
export function verifyStripeWebhookSignature(
  payload: string,
  signatureHeader: string | null,
  webhookSecret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const parts = signatureHeader.split(',').map((s) => s.trim());
  const tPart = parts.find((p) => p.startsWith('t='));
  const v1Parts = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!tPart || v1Parts.length === 0) return false;

  const timestamp = Number(tPart.slice(2));
  if (!Number.isFinite(timestamp) || Math.abs(nowSeconds - timestamp) > 300) return false;

  const expected = createHmac('sha256', webhookSecret).update(`${timestamp}.${payload}`).digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');

  return v1Parts.some((sig) => {
    const sigBuf = Buffer.from(sig, 'utf8');
    return sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf);
  });
}
```

---

### S7 — Create Phase 1 unit tests `src/server/infrastructure/entitlements/__tests__/entitlements.test.ts`
- **Prerequisites:** `S3`–`S6`. Target must not exist.
- **Target:** `src/server/infrastructure/entitlements/__tests__/entitlements.test.ts`
- **Action:** Create.

```ts
import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TIER_LIMITS,
  inheritedMemberBenefitTier,
  pickHigherBenefitTier,
} from '@/src/shared/entitlements';
import { verifyStripeWebhookSignature } from '../stripe';

const mockFindUnique = vi.fn();
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({
  prisma: {
    user: { findUnique: (...args: unknown[]) => mockFindUnique(...args) },
    familyGroup: { findUnique: vi.fn().mockResolvedValue(null) },
  },
}));

import {
  clearEntitlementCacheForTests,
  invalidateUserEntitlements,
  resolveEntitlementsForUserId,
} from '../resolver';

describe('entitlements tiers & resolver', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearEntitlementCacheForTests();
  });

  it('orders tier benefits accurately and inherits Pro/Elite from Pro+/Elite+ families', () => {
    expect(inheritedMemberBenefitTier('PRO_PLUS')).toBe('PRO');
    expect(inheritedMemberBenefitTier('ELITE_PLUS')).toBe('ELITE');
    expect(inheritedMemberBenefitTier('PRO')).toBe('FREE');
    expect(pickHigherBenefitTier('FREE', 'PRO')).toBe('PRO');
    expect(pickHigherBenefitTier('PRO', 'ELITE')).toBe('ELITE');
    expect(TIER_LIMITS.PRO_PLUS.maxFamilySeats).toBe(6);
    expect(TIER_LIMITS.ELITE_PLUS.mcpHostedHttpAllowed).toBe(true);
    expect(TIER_LIMITS.PRO.mcpHostedHttpAllowed).toBe(false);
  });

  it('treats null and shared guest accounts as GUEST with zero cloud quotas', async () => {
    const anon = await resolveEntitlementsForUserId(null);
    expect(anon.effectiveTier).toBe('GUEST');
    expect(anon.limits.cohortIntakesPer30Days).toBe(0);

    mockFindUnique.mockResolvedValueOnce({
      id: 'u_guest',
      email: 'guest@undone.com',
      subscription: null,
      ownedFamily: null,
      familyMembership: null,
    });
    const guest = await resolveEntitlementsForUserId('u_guest');
    expect(guest.effectiveTier).toBe('GUEST');
    expect(guest.guest).toBe(true);
  });

  it('inherits ELITE benefits from an active ELITE_PLUS family owner and revokes on invalidation', async () => {
    mockFindUnique.mockResolvedValueOnce({
      id: 'u_member',
      email: 'member@undone.dev',
      subscription: null,
      ownedFamily: null,
      familyMembership: {
        familyId: 'fam_1',
        family: {
          id: 'fam_1',
          ownerId: 'u_owner',
          owner: {
            subscription: {
              tier: 'ELITE_PLUS',
              status: 'ACTIVE',
              currentPeriodEnd: new Date(Date.now() + 86_400_000),
            },
          },
        },
      },
    });

    const first = await resolveEntitlementsForUserId('u_member');
    expect(first.ownTier).toBe('FREE');
    expect(first.inheritedFromFamilyTier).toBe('ELITE');
    expect(first.effectiveTier).toBe('ELITE');
    expect(first.limits.mcpHostedHttpAllowed).toBe(true);

    // Cached read avoids DB hit
    const cached = await resolveEntitlementsForUserId('u_member');
    expect(cached.effectiveTier).toBe('ELITE');
    expect(mockFindUnique).toHaveBeenCalledTimes(1);

    // Invalidate drops back to FREE when removed from family
    invalidateUserEntitlements('u_member');
    mockFindUnique.mockResolvedValueOnce({
      id: 'u_member',
      email: 'member@undone.dev',
      subscription: null,
      ownedFamily: null,
      familyMembership: null,
    });
    const afterLeave = await resolveEntitlementsForUserId('u_member');
    expect(afterLeave.effectiveTier).toBe('FREE');
    expect(afterLeave.limits.mcpCloudAllowed).toBe(false);
  });

  it('verifies Stripe HMAC-SHA256 webhook signatures cleanly', () => {
    const secret = 'whsec_test_123';
    const payload = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
    const ts = 1_750_000_000;
    const sig = createHmac('sha256', secret).update(`${ts}.${payload}`).digest('hex');

    expect(verifyStripeWebhookSignature(payload, `t=${ts},v1=${sig}`, secret, ts + 5)).toBe(true);
    expect(verifyStripeWebhookSignature(payload, `t=${ts},v1=deadbeef`, secret, ts + 5)).toBe(false);
    expect(verifyStripeWebhookSignature(payload, `t=${ts},v1=${sig}`, secret, ts + 400)).toBe(false);
  });
});
```

---

## Phase 2 — Billing, Stripe Webhooks & Family Plan Management

### S8 — Create `src/modules/auth-user/server/billing/billing.service.ts`
- **Prerequisites:** `S1`, `S5`, `S6`. Target must not exist.
- **Target:** `src/modules/auth-user/server/billing/billing.service.ts`
- **Action:** Create.

```ts
import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import {
  invalidateFamilyEntitlements,
  invalidateUserEntitlements,
  resolveEntitlementsForUserId,
} from '@/src/server/infrastructure/entitlements/resolver';
import {
  getStripePriceId,
  isStripeConfigured,
  stripeFormRequest,
  tierFromStripePriceId,
} from '@/src/server/infrastructure/entitlements/stripe';
import { isFamilyPlanTier, type BillingCycle, type PaidTier, type PlanTier } from '@/src/shared/entitlements';

export class BillingError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'BillingError';
  }
}

export async function getBillingStatus(userId: string) {
  const ent = await resolveEntitlementsForUserId(userId);
  return {
    ownTier: ent.ownTier,
    inheritedFromFamilyTier: ent.inheritedFromFamilyTier,
    effectiveTier: ent.effectiveTier,
    limits: ent.limits,
    subscriptionStatus: ent.subscriptionStatus,
    currentPeriodEnd: ent.currentPeriodEnd,
    cancelAtPeriodEnd: ent.cancelAtPeriodEnd,
    familyId: ent.familyId,
    isFamilyOwner: ent.isFamilyOwner,
    stripeConfigured: isStripeConfigured(),
  };
}

async function ensureFamilyGroupForOwner(userId: string, tier: PlanTier) {
  if (!isFamilyPlanTier(tier)) return null;
  const existing = await prisma.familyGroup.findUnique({ where: { ownerId: userId } });
  if (existing) return existing;
  return prisma.familyGroup.create({
    data: {
      ownerId: userId,
      name: 'Family Plan',
      maxSeats: 6,
      members: { create: { userId, role: 'OWNER' } },
    },
  });
}

export async function createCheckoutSession(
  userId: string,
  tier: PaidTier,
  cycle: BillingCycle,
  originUrl: string,
): Promise<{ url: string; mode: 'stripe' | 'sandbox' }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, subscription: true },
  });
  if (!user) throw new BillingError('Account not found.', 404);

  if (!isStripeConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      throw new BillingError('Billing is not configured on this server.', 503);
    }
    const periodEnd = new Date(Date.now() + (cycle === 'yearly' ? 365 : 30) * 86_400_000);
    await prisma.subscription.upsert({
      where: { userId },
      create: {
        userId,
        tier,
        status: 'ACTIVE',
        billingCycle: cycle,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
      },
      update: {
        tier,
        status: 'ACTIVE',
        billingCycle: cycle,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
      },
    });
    const fam = await ensureFamilyGroupForOwner(userId, tier);
    invalidateUserEntitlements(userId);
    if (fam) await invalidateFamilyEntitlements(fam.id);
    return { url: `${originUrl}/settings?tab=billing&checkout=sandbox_success`, mode: 'sandbox' };
  }

  const priceId = getStripePriceId(tier, cycle);
  if (!priceId) throw new BillingError(`Stripe price is not configured for ${tier} (${cycle}).`, 503);

  const params: Record<string, string> = {
    mode: 'subscription',
    'line_items[0][price]': priceId,
    'line_items[0][quantity]': '1',
    success_url: `${originUrl}/settings?tab=billing&checkout=success`,
    cancel_url: `${originUrl}/settings?tab=billing&checkout=canceled`,
    client_reference_id: userId,
    'metadata[userId]': userId,
    'metadata[tier]': tier,
    'metadata[cycle]': cycle,
  };
  if (user.subscription?.stripeCustomerId) {
    params.customer = user.subscription.stripeCustomerId;
  } else if (user.email) {
    params.customer_email = user.email;
  }

  const session = await stripeFormRequest<{ url?: string }>('/checkout/sessions', params);
  if (!session.url) throw new BillingError('Stripe did not return a checkout URL.', 502);
  return { url: session.url, mode: 'stripe' };
}

export async function createPortalSession(userId: string, originUrl: string): Promise<{ url: string; mode: 'stripe' | 'sandbox' }> {
  const sub = await prisma.subscription.findUnique({ where: { userId } });
  if (!isStripeConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      throw new BillingError('Billing portal is unavailable.', 503);
    }
    return { url: `${originUrl}/settings?tab=billing`, mode: 'sandbox' };
  }
  if (!sub?.stripeCustomerId) {
    throw new BillingError('No active billing customer found for this account.', 400);
  }
  const portal = await stripeFormRequest<{ url?: string }>('/billing_portal/sessions', {
    customer: sub.stripeCustomerId,
    return_url: `${originUrl}/settings?tab=billing`,
  });
  if (!portal.url) throw new BillingError('Could not open billing portal.', 502);
  return { url: portal.url, mode: 'stripe' };
}

function mapStripeStatus(status: string | undefined): 'ACTIVE' | 'TRIALING' | 'PAST_DUE' | 'CANCELED' | 'INACTIVE' {
  switch (status) {
    case 'active':
      return 'ACTIVE';
    case 'trialing':
      return 'TRIALING';
    case 'past_due':
      return 'PAST_DUE';
    case 'canceled':
    case 'unpaid':
      return 'CANCELED';
    default:
      return 'INACTIVE';
  }
}

export async function handleStripeWebhookEvent(event: { type: string; data?: { object?: Record<string, unknown> } }): Promise<void> {
  const obj = event.data?.object ?? {};

  if (event.type === 'checkout.session.completed') {
    const metadata = (obj.metadata as Record<string, string> | undefined) ?? {};
    const userId = metadata.userId || (typeof obj.client_reference_id === 'string' ? obj.client_reference_id : '');
    const tier = (metadata.tier as PaidTier | undefined) ?? 'PRO';
    const cycle = (metadata.cycle as BillingCycle | undefined) ?? 'monthly';
    if (!userId) return;

    await prisma.subscription.upsert({
      where: { userId },
      create: {
        userId,
        tier,
        status: 'ACTIVE',
        billingCycle: cycle,
        stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : null,
        stripeSubscriptionId: typeof obj.subscription === 'string' ? obj.subscription : null,
        currentPeriodEnd: new Date(Date.now() + (cycle === 'yearly' ? 365 : 30) * 86_400_000),
      },
      update: {
        tier,
        status: 'ACTIVE',
        billingCycle: cycle,
        stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : undefined,
        stripeSubscriptionId: typeof obj.subscription === 'string' ? obj.subscription : undefined,
      },
    });
    const fam = await ensureFamilyGroupForOwner(userId, tier);
    invalidateUserEntitlements(userId);
    if (fam) await invalidateFamilyEntitlements(fam.id);
    return;
  }

  if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    const stripeSubId = typeof obj.id === 'string' ? obj.id : '';
    if (!stripeSubId) return;
    const subRow = await prisma.subscription.findUnique({ where: { stripeSubscriptionId: stripeSubId } });
    if (!subRow) return;

    const items = (obj.items as { data?: Array<{ price?: { id?: string } }> } | undefined)?.data ?? [];
    const priceId = items[0]?.price?.id;
    const matched = priceId ? tierFromStripePriceId(priceId) : null;
    const nextStatus = event.type === 'customer.subscription.deleted' ? 'CANCELED' : mapStripeStatus(typeof obj.status === 'string' ? obj.status : undefined);
    const periodEndSec = typeof obj.current_period_end === 'number' ? obj.current_period_end : null;

    await prisma.subscription.update({
      where: { id: subRow.id },
      data: {
        status: nextStatus,
        tier: nextStatus === 'CANCELED' ? 'FREE' : (matched?.tier ?? subRow.tier),
        billingCycle: matched?.cycle ?? subRow.billingCycle,
        cancelAtPeriodEnd: Boolean(obj.cancel_at_period_end),
        ...(periodEndSec ? { currentPeriodEnd: new Date(periodEndSec * 1000) } : {}),
      },
    });
    if (matched?.tier && nextStatus === 'ACTIVE') {
      await ensureFamilyGroupForOwner(subRow.userId, matched.tier);
    }
    invalidateUserEntitlements(subRow.userId);
    const fam = await prisma.familyGroup.findUnique({ where: { ownerId: subRow.userId }, select: { id: true } });
    if (fam) await invalidateFamilyEntitlements(fam.id);
  }
}
```

---

### S9 — Create `src/modules/auth-user/server/family/family.service.ts`
- **Prerequisites:** `S1`, `S5`. Target must not exist.
- **Target:** `src/modules/auth-user/server/family/family.service.ts`
- **Action:** Create.

```ts
import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import {
  invalidateFamilyEntitlements,
  invalidateUserEntitlements,
  resolveEntitlementsForUserId,
} from '@/src/server/infrastructure/entitlements/resolver';
import { isFamilyPlanTier } from '@/src/shared/entitlements';

export class FamilyError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'FamilyError';
  }
}

const hashToken = (raw: string) => createHash('sha256').update(raw).digest('hex');

export async function getFamilyOverview(userId: string) {
  const ent = await resolveEntitlementsForUserId(userId);
  if (!ent.familyId) {
    return {
      hasFamily: false,
      isOwner: false,
      canManage: isFamilyPlanTier(ent.ownTier),
      ownTier: ent.ownTier,
      effectiveTier: ent.effectiveTier,
      family: null,
    };
  }

  const family = await prisma.familyGroup.findUnique({
    where: { id: ent.familyId },
    include: {
      owner: { select: { id: true, name: true, email: true, username: true } },
      members: {
        orderBy: { joinedAt: 'asc' },
        include: { user: { select: { id: true, name: true, email: true, username: true } } },
      },
      invites: {
        where: { revokedAt: null, usedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, email: true, expiresAt: true, createdAt: true },
      },
    },
  });

  if (!family) {
    return {
      hasFamily: false,
      isOwner: false,
      canManage: isFamilyPlanTier(ent.ownTier),
      ownTier: ent.ownTier,
      effectiveTier: ent.effectiveTier,
      family: null,
    };
  }

  const isOwner = family.ownerId === userId;
  return {
    hasFamily: true,
    isOwner,
    canManage: isOwner && isFamilyPlanTier(ent.ownTier),
    ownTier: ent.ownTier,
    effectiveTier: ent.effectiveTier,
    family: {
      id: family.id,
      name: family.name,
      maxSeats: family.maxSeats,
      usedSeats: family.members.length,
      owner: family.owner,
      members: family.members.map((m) => ({
        userId: m.userId,
        role: m.role,
        joinedAt: m.joinedAt.toISOString(),
        name: m.user.name,
        email: m.user.email,
        username: m.user.username,
      })),
      invites: isOwner
        ? family.invites.map((i) => ({
            id: i.id,
            email: i.email,
            expiresAt: i.expiresAt.toISOString(),
            createdAt: i.createdAt.toISOString(),
          }))
        : [],
    },
  };
}

export async function renameFamily(ownerId: string, name: string) {
  const clean = name.trim().slice(0, 60);
  if (!clean) throw new FamilyError('Family name cannot be empty.');
  const ent = await resolveEntitlementsForUserId(ownerId);
  if (!isFamilyPlanTier(ent.ownTier)) {
    throw new FamilyError('Upgrade to Pro+ or Elite+ to manage a Family Plan.', 403);
  }
  const family = await prisma.familyGroup.findUnique({ where: { ownerId } });
  if (!family) throw new FamilyError('Family group not found.', 404);
  return prisma.familyGroup.update({ where: { id: family.id }, data: { name: clean } });
}

export async function createFamilyInvite(ownerId: string, email: string, originUrl: string) {
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new FamilyError('Enter a valid email address.');
  }
  const ent = await resolveEntitlementsForUserId(ownerId);
  if (!isFamilyPlanTier(ent.ownTier)) {
    throw new FamilyError('Only Pro+ and Elite+ owners can invite family members.', 403);
  }

  const rawToken = randomBytes(24).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 86_400_000);

  const invite = await prisma.$transaction(async (tx) => {
    let family = await tx.familyGroup.findUnique({ where: { ownerId } });
    if (!family) {
      family = await tx.familyGroup.create({
        data: {
          ownerId,
          name: 'Family Plan',
          maxSeats: 6,
          members: { create: { userId: ownerId, role: 'OWNER' } },
        },
      });
    }
    await tx.$queryRaw`SELECT 1 FROM family_groups WHERE id = ${family.id} FOR UPDATE`;
    const memberCount = await tx.familyMember.count({ where: { familyId: family.id } });
    if (memberCount >= family.maxSeats) {
      throw new FamilyError(`All ${family.maxSeats} family seats are occupied.`, 409);
    }
    return tx.familyInvite.create({
      data: { familyId: family.id, email: cleanEmail, tokenHash, expiresAt },
    });
  });

  return {
    id: invite.id,
    email: invite.email,
    expiresAt: invite.expiresAt.toISOString(),
    inviteUrl: `${originUrl}/settings/family/accept?token=${encodeURIComponent(rawToken)}`,
  };
}

export async function revokeFamilyInvite(ownerId: string, inviteId: string) {
  const family = await prisma.familyGroup.findUnique({ where: { ownerId } });
  if (!family) throw new FamilyError('Family group not found.', 404);
  const updated = await prisma.familyInvite.updateMany({
    where: { id: inviteId, familyId: family.id, revokedAt: null, usedAt: null },
    data: { revokedAt: new Date() },
  });
  if (updated.count === 0) throw new FamilyError('Invite not found or already used.', 404);
  return { ok: true };
}

export async function acceptFamilyInvite(userId: string, rawToken: string) {
  if (!rawToken.trim()) throw new FamilyError('Invite token is required.');
  const tokenHash = hashToken(rawToken.trim());

  const result = await prisma.$transaction(async (tx) => {
    const invite = await tx.familyInvite.findUnique({
      where: { tokenHash },
      include: { family: true },
    });
    if (!invite || invite.revokedAt || invite.usedAt || invite.expiresAt.getTime() <= Date.now()) {
      throw new FamilyError('This family invite is invalid or has expired.', 410);
    }

    await tx.$queryRaw`SELECT 1 FROM family_groups WHERE id = ${invite.familyId} FOR UPDATE`;

    const existingMembership = await tx.familyMember.findUnique({ where: { userId } });
    if (existingMembership) {
      if (existingMembership.familyId === invite.familyId) {
        return { familyId: invite.familyId, alreadyMember: true };
      }
      throw new FamilyError('You already belong to another family plan. Leave it first.', 409);
    }

    const seatCount = await tx.familyMember.count({ where: { familyId: invite.familyId } });
    if (seatCount >= invite.family.maxSeats) {
      throw new FamilyError('This family plan has reached its 6-seat limit.', 409);
    }

    await tx.familyMember.create({
      data: { familyId: invite.familyId, userId, role: 'MEMBER' },
    });
    await tx.familyInvite.update({
      where: { id: invite.id },
      data: { usedAt: new Date(), usedById: userId },
    });
    return { familyId: invite.familyId, alreadyMember: false };
  });

  invalidateUserEntitlements(userId);
  await invalidateFamilyEntitlements(result.familyId);
  return result;
}

export async function removeFamilyMember(actorId: string, targetUserId: string) {
  const family = await prisma.familyGroup.findFirst({
    where: { OR: [{ ownerId: actorId }, { members: { some: { userId: actorId } } }] },
    select: { id: true, ownerId: true },
  });
  if (!family) throw new FamilyError('Family group not found.', 404);

  const isOwner = family.ownerId === actorId;
  const isSelf = actorId === targetUserId;
  if (!isOwner && !isSelf) {
    throw new FamilyError('Only the family owner can remove other members.', 403);
  }
  if (targetUserId === family.ownerId) {
    throw new FamilyError('The family owner cannot leave while owning the family plan.', 400);
  }

  const deleted = await prisma.familyMember.deleteMany({
    where: { familyId: family.id, userId: targetUserId },
  });
  if (deleted.count === 0) throw new FamilyError('Member not found.', 404);

  invalidateUserEntitlements(targetUserId);
  await invalidateFamilyEntitlements(family.id);
  return { ok: true };
}
```

---

### S10 — Create `src/app/api/billing/status/route.ts`
- **Prerequisites:** `S8`. Target must not exist.
- **Target:** `src/app/api/billing/status/route.ts`
- **Action:** Create.

```ts
import { NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { guestEntitlements } from '@/src/server/infrastructure/entitlements/resolver';
import { getBillingStatus } from '@/src/modules/auth-user/server/billing/billing.service';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    const g = guestEntitlements();
    return NextResponse.json(
      { ...g, stripeConfigured: false },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
  const status = await getBillingStatus(user.id);
  return NextResponse.json(status, { headers: { 'Cache-Control': 'private, no-store' } });
}
```

---

### S11 — Create `src/app/api/billing/checkout/route.ts`
- **Prerequisites:** `S8`. Target must not exist.
- **Target:** `src/app/api/billing/checkout/route.ts`
- **Action:** Create.

```ts
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { BillingError, createCheckoutSession } from '@/src/modules/auth-user/server/billing/billing.service';

export const dynamic = 'force-dynamic';

const schema = z.object({
  tier: z.enum(['PRO', 'PRO_PLUS', 'ELITE', 'ELITE_PLUS']),
  cycle: z.enum(['monthly', 'yearly']).default('monthly'),
});

export async function POST(request: Request) {
  const originCheck = validateMutationOrigin(request);
  if (!originCheck.valid) return originCheck.errorResponse!;

  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Sign in with your own account to upgrade.' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid plan selection.' }, { status: 400 });
  }

  try {
    const result = await createCheckoutSession(user.id, parsed.data.tier, parsed.data.cycle, new URL(request.url).origin);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    if (err instanceof BillingError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[billing/checkout]', err);
    return NextResponse.json({ error: 'Could not start checkout.' }, { status: 500 });
  }
}
```

---

### S12 — Create `src/app/api/billing/portal/route.ts`
- **Prerequisites:** `S8`. Target must not exist.
- **Target:** `src/app/api/billing/portal/route.ts`
- **Action:** Create.

```ts
import { NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { BillingError, createPortalSession } from '@/src/modules/auth-user/server/billing/billing.service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const originCheck = validateMutationOrigin(request);
  if (!originCheck.valid) return originCheck.errorResponse!;

  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await createPortalSession(user.id, new URL(request.url).origin);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    if (err instanceof BillingError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Could not open billing portal.' }, { status: 500 });
  }
}
```

---

### S13 — Create `src/app/api/billing/webhook/route.ts`
- **Prerequisites:** `S6`, `S8`. Target must not exist.
- **Target:** `src/app/api/billing/webhook/route.ts`
- **Action:** Create.

```ts
import { NextResponse } from 'next/server';
import { verifyStripeWebhookSignature } from '@/src/server/infrastructure/entitlements/stripe';
import { handleStripeWebhookEvent } from '@/src/modules/auth-user/server/billing/billing.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET ?? '';
  if (!secret) {
    return NextResponse.json({ error: 'Webhook secret not configured.' }, { status: 503 });
  }
  const rawBody = await request.text();
  const sig = request.headers.get('stripe-signature');
  if (!verifyStripeWebhookSignature(rawBody, sig, secret)) {
    return NextResponse.json({ error: 'Invalid Stripe signature.' }, { status: 400 });
  }

  try {
    const event = JSON.parse(rawBody) as { type: string; data?: { object?: Record<string, unknown> } };
    await handleStripeWebhookEvent(event);
    return NextResponse.json({ received: true });
  } catch (err) {
    console.error('[billing/webhook]', err);
    return NextResponse.json({ error: 'Webhook processing failed.' }, { status: 500 });
  }
}
```

---

### S14 — Create `src/app/api/family/route.ts`
- **Prerequisites:** `S9`. Target must not exist.
- **Target:** `src/app/api/family/route.ts`
- **Action:** Create.

```ts
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { FamilyError, getFamilyOverview, renameFamily } from '@/src/modules/auth-user/server/family/family.service';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Sign in with your own account.' }, { status: 401 });
  }
  return NextResponse.json(await getFamilyOverview(user.id), { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function PATCH(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const parsed = z.object({ name: z.string().min(1).max(60) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid family name.' }, { status: 400 });
  try {
    const updated = await renameFamily(user.id, parsed.data.name);
    return NextResponse.json({ ok: true, name: updated.name });
  } catch (err) {
    if (err instanceof FamilyError) return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json({ error: 'Could not rename family.' }, { status: 500 });
  }
}
```

---

### S15 — Create `src/app/api/family/invites/route.ts`
- **Prerequisites:** `S9`. Target must not exist.
- **Target:** `src/app/api/family/invites/route.ts`
- **Action:** Create.

```ts
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import {
  createFamilyInvite,
  FamilyError,
  revokeFamilyInvite,
} from '@/src/modules/auth-user/server/family/family.service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const parsed = z.object({ email: z.string().email() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Valid email is required.' }, { status: 400 });
  try {
    const invite = await createFamilyInvite(user.id, parsed.data.email, new URL(request.url).origin);
    return NextResponse.json(invite, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    if (err instanceof FamilyError) return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json({ error: 'Could not create invite.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const parsed = z.object({ inviteId: z.string().min(1) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'inviteId is required.' }, { status: 400 });
  try {
    return NextResponse.json(await revokeFamilyInvite(user.id, parsed.data.inviteId));
  } catch (err) {
    if (err instanceof FamilyError) return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json({ error: 'Could not revoke invite.' }, { status: 500 });
  }
}
```

---

### S16 — Create `src/app/api/family/accept/route.ts`
- **Prerequisites:** `S9`. Target must not exist.
- **Target:** `src/app/api/family/accept/route.ts`
- **Action:** Create.

```ts
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { acceptFamilyInvite, FamilyError } from '@/src/modules/auth-user/server/family/family.service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Sign in with your own account to join a family plan.' }, { status: 401 });
  }
  const parsed = z.object({ token: z.string().min(1) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invite token is required.' }, { status: 400 });
  try {
    return NextResponse.json(await acceptFamilyInvite(user.id, parsed.data.token));
  } catch (err) {
    if (err instanceof FamilyError) return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json({ error: 'Could not accept invite.' }, { status: 500 });
  }
}
```

---

### S17 — Create `src/app/api/family/members/[userId]/route.ts`
- **Prerequisites:** `S9`. Target must not exist.
- **Target:** `src/app/api/family/members/[userId]/route.ts`
- **Action:** Create.

```ts
import { NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { FamilyError, removeFamilyMember } from '@/src/modules/auth-user/server/family/family.service';

export const dynamic = 'force-dynamic';

export async function DELETE(request: Request, { params }: { params: Promise<{ userId: string }> }) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const actor = await getUser();
  if (!actor?.id || isSharedGuestAccount(actor)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { userId } = await params;
  try {
    return NextResponse.json(await removeFamilyMember(actor.id, userId));
  } catch (err) {
    if (err instanceof FamilyError) return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json({ error: 'Could not remove member.' }, { status: 500 });
  }
}
```

---

### S18 — Create Phase 2 tests `src/modules/auth-user/server/__tests__/family-billing.test.ts`
- **Prerequisites:** `S8`, `S9`. Target must not exist.
- **Target:** `src/modules/auth-user/server/__tests__/family-billing.test.ts`
- **Action:** Create.

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FamilyError, acceptFamilyInvite, createFamilyInvite, removeFamilyMember } from '../family/family.service';

const mockTx = {
  $queryRaw: vi.fn().mockResolvedValue([]),
  familyGroup: { findUnique: vi.fn(), create: vi.fn() },
  familyMember: { findUnique: vi.fn(), count: vi.fn(), create: vi.fn() },
  familyInvite: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
};

const mockPrisma = {
  $transaction: vi.fn(async (fn: (tx: typeof mockTx) => unknown) => fn(mockTx)),
  familyGroup: { findUnique: vi.fn(), findFirst: vi.fn() },
  familyMember: { deleteMany: vi.fn() },
};

vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: mockPrisma }));

const mockResolve = vi.fn();
vi.mock('@/src/server/infrastructure/entitlements/resolver', () => ({
  resolveEntitlementsForUserId: (...args: unknown[]) => mockResolve(...args),
  invalidateUserEntitlements: vi.fn(),
  invalidateFamilyEntitlements: vi.fn().mockResolvedValue(undefined),
}));

describe('family plan service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('blocks non-family tier owners from creating invites', async () => {
    mockResolve.mockResolvedValueOnce({ ownTier: 'PRO', effectiveTier: 'PRO' });
    await expect(createFamilyInvite('u_pro', 'kid@undone.dev', 'https://undone.one')).rejects.toThrow(FamilyError);
  });

  it('enforces 6-seat cap when accepting an invite', async () => {
    mockTx.familyInvite.findUnique.mockResolvedValueOnce({
      id: 'inv_1',
      familyId: 'fam_1',
      revokedAt: null,
      usedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      family: { id: 'fam_1', maxSeats: 6 },
    });
    mockTx.familyMember.findUnique.mockResolvedValueOnce(null);
    mockTx.familyMember.count.mockResolvedValueOnce(6);

    await expect(acceptFamilyInvite('u_7', 'secret-token')).rejects.toThrow('6-seat limit');
  });

  it('prevents removing another member unless actor is family owner', async () => {
    mockPrisma.familyGroup.findFirst.mockResolvedValueOnce({ id: 'fam_1', ownerId: 'u_owner' });
    await expect(removeFamilyMember('u_member1', 'u_member2')).rejects.toThrow('Only the family owner');
  });
});
```

---

## Phase 3 — Site-Wide Cost & Abuse Enforcement (`GUEST` / `FREE` / `PRO` / `ELITE`)

### S19 — Enforce 30-day cohort intake quota per effective tier in `src/app/api/cohort-builder/intake/route.ts`
- **Prerequisites:** `S5`.
- **Target:** `src/app/api/cohort-builder/intake/route.ts`
- **Action:** Replace block (2 edits).

Original block 1:
```ts
import { dispatchInteractionExecution } from '@/src/server/interaction-dispatch.runtime';
import { devLogger } from '@/src/shared/lib/dev-logger';
```

Replacement block 1:
```ts
import { dispatchInteractionExecution } from '@/src/server/interaction-dispatch.runtime';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { countTry } from '@/src/server/infrastructure/rateLimit';
import { devLogger } from '@/src/shared/lib/dev-logger';
```

Original block 2:
```ts
  if (!cohortIntakeEnabled(ownerId, process.env)) {
    logger.warn(`Rejected intake POST: INTAKE_DISABLED for ownerId=${ownerId}`);
    return reply({ code: 'INTAKE_DISABLED' }, 403);
  }
  // Per-owner creation budget (idempotent retries count too). Fails open if the limiter store is down.
```

Replacement block 2:
```ts
  if (!cohortIntakeEnabled(ownerId, process.env)) {
    logger.warn(`Rejected intake POST: INTAKE_DISABLED for ownerId=${ownerId}`);
    return reply({ code: 'INTAKE_DISABLED' }, 403);
  }
  const ent = await resolveEntitlementsForUserId(ownerId);
  const intakeLimit = ent.limits.cohortIntakesPer30Days;
  if (intakeLimit <= 0) {
    return reply({ code: 'UPGRADE_REQUIRED', error: 'Sign in with a personal account to create cohorts.', upgradeUrl: '/settings?tab=billing' }, 403);
  }
  if (!(await countTry('tier-cohort-intake-30d', ownerId, intakeLimit, 30 * 24 * 60))) {
    return reply(
      {
        code: 'TIER_QUOTA_EXCEEDED',
        error: `Your ${ent.limits.label} plan includes ${intakeLimit} cohort builds per 30 days. Upgrade for more.`,
        upgradeUrl: '/settings?tab=billing',
      },
      429,
    );
  }
  // Per-owner creation budget (idempotent retries count too). Fails open if the limiter store is down.
```

---

### S20 — Enforce tier-aware AI concurrency & hourly turns in `src/modules/cohort-builder/server/cohort-builder/budget-policy.ts`
- **Prerequisites:** `S5`.
- **Target:** `src/modules/cohort-builder/server/cohort-builder/budget-policy.ts`
- **Action:** Replace block (2 edits).

Original block 1:
```ts
import 'server-only';
import { Prisma } from '@/generated/prisma/client';
```

Replacement block 1:
```ts
import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
```

Original block 2:
```ts
export async function checkUserConcurrency(
  tx: Prisma.TransactionClient,
  params: { userId: string; workspaceId?: string; limit?: number }
): Promise<number> {
  const limit = params.limit ?? maxUserConcurrentRuns();
```

Replacement block 2:
```ts
export async function checkUserConcurrency(
  tx: Prisma.TransactionClient,
  params: { userId: string; workspaceId?: string; limit?: number }
): Promise<number> {
  const tierLimit = params.limit === undefined ? (await resolveEntitlementsForUserId(params.userId)).limits.maxConcurrentAiRuns : params.limit;
  const limit = params.limit ?? Math.min(maxUserConcurrentRuns(), Math.max(0, tierLimit));
  if (limit <= 0) {
    throw new UserConcurrencyExceededError('Guest accounts cannot run AI cohort builds. Please sign in.');
  }
```

Original block 3:
```ts
export async function reserveModelTurnBudget(
  tx: Prisma.TransactionClient,
  params: { userId: string; workspaceId: string; runId?: string; now?: Date; limit?: number }
): Promise<ModelTurnReservation> {
  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  const hour = Math.floor(nowMs / 3_600_000);
  const key = `user:${params.userId}:model_turn:${hour}`;
  const expiresAt = new Date((hour + 2) * 3_600_000);
  const limit = params.limit ?? hourlyUserModelTurns();
```

Replacement block 3:
```ts
export async function reserveModelTurnBudget(
  tx: Prisma.TransactionClient,
  params: { userId: string; workspaceId: string; runId?: string; now?: Date; limit?: number }
): Promise<ModelTurnReservation> {
  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  const hour = Math.floor(nowMs / 3_600_000);
  const key = `user:${params.userId}:model_turn:${hour}`;
  const expiresAt = new Date((hour + 2) * 3_600_000);
  const tierTurns = params.limit === undefined ? (await resolveEntitlementsForUserId(params.userId)).limits.aiTurnsPerHour : params.limit;
  const limit = params.limit ?? Math.min(hourlyUserModelTurns(), Math.max(0, tierTurns));
  if (limit <= 0) {
    throw new UserBudgetExceededError('Sign in with your own account to use AI generation.');
  }
```

---

### S21 — Enforce tier PDF byte & daily upload caps in `src/app/api/cohort-builder/workspaces/[workspaceId]/pdf/route.ts`
- **Prerequisites:** `S5`.
- **Target:** `src/app/api/cohort-builder/workspaces/[workspaceId]/pdf/route.ts`
- **Action:** Replace block (2 edits).

Original block 1:
```ts
import { dispatchInteractionExecution } from '@/src/server/interaction-dispatch.runtime';
import { z } from 'zod';
```

Replacement block 1:
```ts
import { dispatchInteractionExecution } from '@/src/server/interaction-dispatch.runtime';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { countTry } from '@/src/server/infrastructure/rateLimit';
import { z } from 'zod';
```

Original block 2:
```ts
  const ownerId = await getCreationOwner(); if (!ownerId) return reply({ code:'UNAUTHORIZED' },401);
  if (request.headers.get('x-owner-id') !== ownerId) return reply({ code:'SESSION_CHANGED' },409);
  if (request.headers.get('content-type') !== 'application/pdf') return reply({ code:'INVALID_PDF_UPLOAD' },415);
  if (!/^\d+$/.test(request.headers.get('x-workspace-revision')??'')) return reply({code:'INVALID_PDF_UPLOAD'},400);
  const label = decodeLabel(request.headers.get('x-source-label'));
  if (label === null) return reply({ code:'INVALID_PDF_UPLOAD' },400);
  const reader = request.body?.getReader(); if (!reader) return reply({ code:'INVALID_PDF_UPLOAD' },400);
  const chunks:Uint8Array[] = []; let count = 0;
  try {
    while (true) { const next = await reader.read(); if (next.done) break;
      count += next.value.length; if (count > PDF_SOURCE_BYTES) { await reader.cancel(); return reply({ code:'PDF_SIZE_LIMIT' },413); } chunks.push(next.value); }
```

Replacement block 2:
```ts
  const ownerId = await getCreationOwner(); if (!ownerId) return reply({ code:'UNAUTHORIZED' },401);
  const ent = await resolveEntitlementsForUserId(ownerId);
  const maxPdfBytes = Math.min(PDF_SOURCE_BYTES, ent.limits.maxPdfBytes);
  if (maxPdfBytes <= 0 || !(await countTry('tier-pdf-daily', ownerId, ent.limits.pdfUploadsPerDay, 24 * 60))) {
    return reply({ code:'TIER_QUOTA_EXCEEDED', upgradeUrl:'/settings?tab=billing' }, 429);
  }
  if (request.headers.get('x-owner-id') !== ownerId) return reply({ code:'SESSION_CHANGED' },409);
  if (request.headers.get('content-type') !== 'application/pdf') return reply({ code:'INVALID_PDF_UPLOAD' },415);
  if (!/^\d+$/.test(request.headers.get('x-workspace-revision')??'')) return reply({code:'INVALID_PDF_UPLOAD'},400);
  const label = decodeLabel(request.headers.get('x-source-label'));
  if (label === null) return reply({ code:'INVALID_PDF_UPLOAD' },400);
  const reader = request.body?.getReader(); if (!reader) return reply({ code:'INVALID_PDF_UPLOAD' },400);
  const chunks:Uint8Array[] = []; let count = 0;
  try {
    while (true) { const next = await reader.read(); if (next.done) break;
      count += next.value.length; if (count > maxPdfBytes) { await reader.cancel(); return reply({ code:'PDF_SIZE_LIMIT' },413); } chunks.push(next.value); }
```

---

### S22 — Enforce tier YouTube import limits in `src/app/api/import/limit.ts`
- **Prerequisites:** `S5`.
- **Target:** `src/app/api/import/limit.ts`
- **Action:** Replace entire file (verified baseline lines 1–14).

```ts
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { addressOf, countTry } from '@/src/server/infrastructure/rateLimit';

/** The refusal for somebody who has had their share this hour, else null. */
export async function tooMany(request: Request, what: 'search' | 'lookup'): Promise<Response | null> {
  const user = await getUser();
  const isPersonalUser = Boolean(user && !isSharedGuestAccount(user));
  const ent = await resolveEntitlementsForUserId(isPersonalUser ? user?.id : null);
  const limit = what === 'search' ? ent.limits.youtubeSearchesPerHour : ent.limits.youtubeLookupsPerHour;
  const who = isPersonalUser ? user!.id : addressOf(request);
  if (!who || (await countTry(`import-${what}`, who, limit))) return null;
  return Response.json(
    {
      error: isPersonalUser
        ? `Hourly YouTube ${what} limit (${limit}/hr) reached for your ${ent.limits.label} plan.`
        : 'Too many requests from this network. Sign in or wait an hour.',
      code: 'TIER_QUOTA_EXCEEDED',
      upgradeUrl: '/settings?tab=billing',
    },
    { status: 429, headers: { 'Cache-Control': 'no-store' } },
  );
}
```

---

### S23 — Enforce GitHub publish rate & payload caps in `src/app/api/personal-workspace/github/publish/route.ts`
- **Prerequisites:** `S5`.
- **Target:** `src/app/api/personal-workspace/github/publish/route.ts`
- **Action:** Replace block (2 edits).

Original block 1:
```ts
import {
  GitHubCredentialsUnavailableError,
  githubUnavailableResponse,
  resolveAuthUser,
```

Replacement block 1:
```ts
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { countTry } from '@/src/server/infrastructure/rateLimit';
import {
  GitHubCredentialsUnavailableError,
  githubUnavailableResponse,
  resolveAuthUser,
```

Original block 2:
```ts
  const user = await resolveAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
```

Replacement block 2:
```ts
  const user = await resolveAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const ent = await resolveEntitlementsForUserId(user.id);
  if (!ent.limits.githubSyncAllowed) {
    return NextResponse.json(
      { ok: false, error: 'Sign in with a personal account to sync notes to GitHub.', code: 'GUEST_RESTRICTED' },
      { status: 403 },
    );
  }
  if (!(await countTry('tier-github-publish', user.id, ent.limits.githubPublishesPerHour, 60))) {
    return NextResponse.json(
      { ok: false, error: `GitHub publish rate limit (${ent.limits.githubPublishesPerHour}/hr) reached.`, code: 'TIER_QUOTA_EXCEEDED' },
      { status: 429 },
    );
  }
```

Original block 3:
```ts
    if (assetBytes > MAX_PUBLICATION_GROUP_BYTES) {
      return NextResponse.json({ ok: false, error: 'Workspace assets exceed the supported publication size; local edits remain available.' }, { status: 413 });
    }
```

Replacement block 3:
```ts
    const maxPublishBytes = Math.min(MAX_PUBLICATION_GROUP_BYTES, ent.limits.maxGithubPublishBytes);
    if (assetBytes > maxPublishBytes) {
      return NextResponse.json(
        {
          ok: false,
          error: `Workspace assets exceed your ${ent.limits.label} plan limit (${Math.round(maxPublishBytes / 1024)} KB); local edits remain saved.`,
          code: 'TIER_QUOTA_EXCEEDED',
          upgradeUrl: '/settings?tab=billing',
        },
        { status: 413 },
      );
    }
```

---

### S24 — Enforce tier active-shared-note cap in `src/modules/notes/server/sharing/sharing.ts`
- **Prerequisites:** `S5`.
- **Target:** `src/modules/notes/server/sharing/sharing.ts`
- **Action:** Replace block (2 edits).

Original block 1:
```ts
import { tell } from '@/src/modules/social/server/people';
import { contents } from './contents';
```

Replacement block 1:
```ts
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { tell } from '@/src/modules/social/server/people';
import { contents } from './contents';
```

Original block 2:
```ts
/** Gives a note its address. Nobody else can read it before `setAudience`. */
export async function startSharing(me: Reader, { noteId, kind }: { noteId: string; kind: NoteKind }): Promise<SharedState> {
  await sweep(me);
  const mine = { ownerId_noteId: { ownerId: me.id, noteId } };
  if (!(await prisma.sharedNote.findUnique({ where: mine, select: { id: true } })) && (await prisma.sharedNote.count({ where: { ownerId: me.id } })) >= SHARE_LIMITS.notes) {
    throw new SharingError(`You can share up to ${SHARE_LIMITS.notes} notes.`, 409);
  }
  return toState(await prisma.sharedNote.upsert({ where: mine, create: { ownerId: me.id, noteId, kind, title: '' }, update: {}, include: stateInclude }));
}
```

Replacement block 2:
```ts
/** Gives a note its address. Nobody else can read it before `setAudience`. */
export async function startSharing(me: Reader, { noteId, kind }: { noteId: string; kind: NoteKind }): Promise<SharedState> {
  await sweep(me);
  const ent = await resolveEntitlementsForUserId(me.id);
  const maxShared = Math.min(SHARE_LIMITS.notes, ent.limits.maxSharedNotes);
  const mine = { ownerId_noteId: { ownerId: me.id, noteId } };
  if (!(await prisma.sharedNote.findUnique({ where: mine, select: { id: true } })) && (await prisma.sharedNote.count({ where: { ownerId: me.id } })) >= maxShared) {
    throw new SharingError(`Your ${ent.limits.label} plan lets you share up to ${maxShared} notes. Upgrade for more.`, 409);
  }
  return toState(await prisma.sharedNote.upsert({ where: mine, create: { ownerId: me.id, noteId, kind, title: '' }, update: {}, include: stateInclude }));
}
```

---

### S25 — Enforce tier content-update rate limits in `src/app/api/notes/shared/respond.ts`
- **Prerequisites:** `S5`.
- **Target:** `src/app/api/notes/shared/respond.ts`
- **Action:** Replace block (2 edits).

Original block 1:
```ts
import { SharingError, type Reader } from '@/src/modules/notes/server/sharing/sharing';
import { SocialError } from '@/src/modules/social/server/people';
```

Replacement block 1:
```ts
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { SharingError, type Reader } from '@/src/modules/notes/server/sharing/sharing';
import { SocialError } from '@/src/modules/social/server/people';
```

Original block 2:
```ts
export async function change(request: Request, limit: keyof typeof LIMITS, work: (me: Reader) => Promise<unknown>) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const me = await socialUser();
  if (!me) return fail('Sign in first.', 401);
  if (me.guest) return fail('Sign in with your own account first. Everybody shares this one.', 403);
  return run(async () => { await notTooOften(me.id, LIMITS[limit]); return work(me); });
}
```

Replacement block 2:
```ts
export async function change(request: Request, limit: keyof typeof LIMITS, work: (me: Reader) => Promise<unknown>) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const me = await socialUser();
  if (!me) return fail('Sign in first.', 401);
  if (me.guest) return fail('Sign in with your own account first. Everybody shares this one.', 403);
  return run(async () => {
    const ent = await resolveEntitlementsForUserId(me.id);
    const tierLimit: readonly [string, number, number] =
      limit === 'content'
        ? ['notes-content', ent.limits.shareContentUpdatesPerHour, 3600]
        : LIMITS[limit];
    await notTooOften(me.id, tierLimit);
    return work(me);
  });
}
```

---

### S26 — Enforce tier study-room creation quotas in `src/modules/studyroom/server/studyroom/studyroom.policy.ts`
- **Prerequisites:** `S5`.
- **Target:** `src/modules/studyroom/server/studyroom/studyroom.policy.ts`
- **Action:** Replace block (2 edits).

Original block 1:
```ts
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
```

Replacement block 1:
```ts
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
```

Original block 2:
```ts
    if (opening && openStandaloneCount >= STUDY_ROOM_LIMITS.MAX_OPEN_STANDALONE_PER_USER) {
      throw new RoomQuotaExceededError(
        `You have reached the limit of ${STUDY_ROOM_LIMITS.MAX_OPEN_STANDALONE_PER_USER} open standalone study rooms`
      );
    }

    // 2. Daily creation limit (past 24 hours)
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentCreationsCount = await db.studyRoom.count({
      where: {
        ownerId: userId,
        createdAt: { gte: oneDayAgo },
      },
    });

    if (recentCreationsCount >= STUDY_ROOM_LIMITS.MAX_CREATIONS_PER_DAY_PER_USER) {
      throw new RoomQuotaExceededError(
        `You have reached the daily creation quota of ${STUDY_ROOM_LIMITS.MAX_CREATIONS_PER_DAY_PER_USER} rooms per 24 hours`
      );
    }
```

Replacement block 2:
```ts
    const ent = await resolveEntitlementsForUserId(userId);
    const maxOpenRooms = Math.min(STUDY_ROOM_LIMITS.MAX_OPEN_STANDALONE_PER_USER, ent.limits.studyRoomMaxOpenStandalone);
    if (opening && openStandaloneCount >= maxOpenRooms) {
      throw new RoomQuotaExceededError(
        `Your ${ent.limits.label} plan allows up to ${maxOpenRooms} open standalone study rooms`
      );
    }

    // 2. Daily creation limit (past 24 hours)
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentCreationsCount = await db.studyRoom.count({
      where: {
        ownerId: userId,
        createdAt: { gte: oneDayAgo },
      },
    });

    const maxDailyRooms = Math.min(STUDY_ROOM_LIMITS.MAX_CREATIONS_PER_DAY_PER_USER, ent.limits.studyRoomCreationsPerDay);
    if (recentCreationsCount >= maxDailyRooms) {
      throw new RoomQuotaExceededError(
        `Your ${ent.limits.label} plan allows up to ${maxDailyRooms} study room creations per 24 hours`
      );
    }
```

---

### S27 — Enforce tier room capacity cap in `src/modules/studyroom/server/studyroom/room-management.service.ts`
- **Prerequisites:** `S5`.
- **Target:** `src/modules/studyroom/server/studyroom/room-management.service.ts`
- **Action:** Replace block (2 edits).

Original block 1:
```ts
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { inviteCodeMatches, studyroomPolicy, type RoomEntity } from './studyroom.policy';
```

Replacement block 1:
```ts
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { inviteCodeMatches, studyroomPolicy, type RoomEntity } from './studyroom.policy';
```

Original block 2:
```ts
    if (capacity < STUDY_ROOM_LIMITS.CAPACITY_MIN || capacity > STUDY_ROOM_LIMITS.CAPACITY_MAX) {
      throw new RoomValidationError(
        `Capacity must be between ${STUDY_ROOM_LIMITS.CAPACITY_MIN} and ${STUDY_ROOM_LIMITS.CAPACITY_MAX}`
      );
    }
```

Replacement block 2:
```ts
    const ent = await resolveEntitlementsForUserId(userId);
    const maxCap = Math.min(STUDY_ROOM_LIMITS.CAPACITY_MAX, Math.max(STUDY_ROOM_LIMITS.CAPACITY_MIN, ent.limits.studyRoomMaxCapacity));
    if (capacity < STUDY_ROOM_LIMITS.CAPACITY_MIN || capacity > maxCap) {
      throw new RoomValidationError(
        `Capacity must be between ${STUDY_ROOM_LIMITS.CAPACITY_MIN} and ${maxCap} on your ${ent.limits.label} plan`
      );
    }
```

---

### S28 — Enforce tier chat file & daily byte caps in `src/modules/messaging/server/chat/files.ts`
- **Prerequisites:** `S5`.
- **Target:** `src/modules/messaging/server/chat/files.ts`
- **Action:** Replace block (2 edits).

Original block 1:
```ts
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { CHAT_LIMITS, type FilePart } from '@/src/modules/messaging/shared/chat';
```

Replacement block 1:
```ts
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { CHAT_LIMITS, type FilePart } from '@/src/modules/messaging/shared/chat';
```

Original block 2:
```ts
  if (!size) throw new ChatError('That file is empty.');
  if (size > CHAT_LIMITS.fileBytes) throw new ChatError(`Files can be up to ${CHAT_LIMITS.fileBytes / 1_000_000} MB.`, 413);
  if (parts !== Math.ceil(size / PART_BYTES) || part >= parts || bytes.length !== (part < parts - 1 ? PART_BYTES : size - part * PART_BYTES)) throw new ChatError(FAILED);

  let id = upload;
  let key: string;
  if (part === 0) {
    await rateLimiterService.enforce(`chat:file:${me.id}`, 60, 60);
    const today = await prisma.chatAttachment.aggregate({ where: { uploaderId: me.id, createdAt: { gt: new Date(Date.now() - DAY) }, NOT: { storageKey: { contains: ':' } } }, _sum: { byteLength: true } });
    if ((today._sum.byteLength ?? 0) + size > CHAT_LIMITS.dayBytes) throw new ChatError('That’s a lot of files for one day. Try again tomorrow.', 429);
```

Replacement block 2:
```ts
  const ent = await resolveEntitlementsForUserId(me.id);
  const maxFileBytes = Math.min(CHAT_LIMITS.fileBytes, ent.limits.chatMaxFileBytes);
  const maxDayBytes = Math.min(CHAT_LIMITS.dayBytes, ent.limits.chatDailyFileBytes);
  if (!size) throw new ChatError('That file is empty.');
  if (maxFileBytes <= 0 || size > maxFileBytes) throw new ChatError(`Your ${ent.limits.label} plan allows files up to ${Math.round(maxFileBytes / 1_000_000)} MB.`, 413);
  if (parts !== Math.ceil(size / PART_BYTES) || part >= parts || bytes.length !== (part < parts - 1 ? PART_BYTES : size - part * PART_BYTES)) throw new ChatError(FAILED);

  let id = upload;
  let key: string;
  if (part === 0) {
    await rateLimiterService.enforce(`chat:file:${me.id}`, 60, 60);
    const today = await prisma.chatAttachment.aggregate({ where: { uploaderId: me.id, createdAt: { gt: new Date(Date.now() - DAY) }, NOT: { storageKey: { contains: ':' } } }, _sum: { byteLength: true } });
    if ((today._sum.byteLength ?? 0) + size > maxDayBytes) throw new ChatError(`Daily upload limit (${Math.round(maxDayBytes / 1_000_000)} MB) reached on your ${ent.limits.label} plan.`, 429);
```

---

### S29 — Enforce anonymous IP protections on `/api/auth/register` & `/api/feed` + add Phase 3 tests
- **Prerequisites:** `S5`.
- **Target 1:** `src/app/api/auth/register/route.ts`
- **Action:** Replace block.

Original block (`src/app/api/auth/register/route.ts`):
```ts
    // A whole campus can share one address, so this is wide.
    const address = addressOf(req);
    if (address && !(await countTry('register', address, 60))) {
      return NextResponse.json({ error: 'Too many tries from here. Give it an hour.' }, { status: 429 });
    }
```

Replacement block (`src/app/api/auth/register/route.ts`):
```ts
    // Protect sign-up DB & abuse budget from anonymous burst traffic.
    const address = addressOf(req);
    if (address && !(await countTry('register', address, 10))) {
      return NextResponse.json({ error: 'Too many tries from here. Give it an hour.' }, { status: 429 });
    }
```

- **Target 2:** `src/app/api/feed/route.ts`
- **Action:** Replace block (2 edits).

Original block 1 (`src/app/api/feed/route.ts`):
```ts
import { auth } from '@/src/server/infrastructure/auth/auth.config';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
```

Replacement block 1 (`src/app/api/feed/route.ts`):
```ts
import { auth } from '@/src/server/infrastructure/auth/auth.config';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { addressOf, countTry } from '@/src/server/infrastructure/rateLimit';
```

Original block 2 (`src/app/api/feed/route.ts`):
```ts
async function handleFeedExecution(
  requestParams: FeedRequest,
  isPost: boolean
): Promise<NextResponse> {
  try {
    const session = await auth();
    const userId = session?.user?.id ?? null;
```

Replacement block 2 (`src/app/api/feed/route.ts`):
```ts
async function handleFeedExecution(
  requestParams: FeedRequest,
  isPost: boolean,
  request?: NextRequest,
): Promise<NextResponse> {
  try {
    const session = await auth();
    const userId = session?.user?.id ?? null;
    const isPersonal = Boolean(userId && !isSharedGuestAccount(session?.user));
    const ent = await resolveEntitlementsForUserId(isPersonal ? userId : null);
    const rateKey = isPersonal ? userId! : (request ? addressOf(request) : null);
    if (rateKey && !(await countTry('feed-req', rateKey, ent.limits.feedRequestsPerHour, 60))) {
      return NextResponse.json({ error: 'Too many feed requests. Slow down for a bit.' }, { status: 429, headers: { 'Cache-Control': 'no-store' } });
    }
```

Original block 3 (`src/app/api/feed/route.ts`):
```ts
    false
  );
}

export async function POST(request: NextRequest) {
```

Replacement block 3 (`src/app/api/feed/route.ts`):
```ts
    false,
    request
  );
}

export async function POST(request: NextRequest) {
```

Original block 4 (`src/app/api/feed/route.ts`):
```ts
  return handleFeedExecution(parseResult.data, true);
}
```

Replacement block 4 (`src/app/api/feed/route.ts`):
```ts
  return handleFeedExecution(parseResult.data, true, request);
}
```

- **Target 3:** Create `src/server/infrastructure/entitlements/__tests__/site-guards.test.ts` (must not exist).

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetUser = vi.fn();
const mockCountTry = vi.fn();
const mockResolve = vi.fn();

vi.mock('@/src/server/infrastructure/auth/getUser', () => ({ getUser: () => mockGetUser() }));
vi.mock('@/src/server/infrastructure/rateLimit', () => ({
  addressOf: () => '203.0.113.5',
  countTry: (...args: unknown[]) => mockCountTry(...args),
}));
vi.mock('@/src/server/infrastructure/entitlements/resolver', () => ({
  resolveEntitlementsForUserId: (...args: unknown[]) => mockResolve(...args),
}));

import { tooMany } from '@/src/app/api/import/limit';
import { TIER_LIMITS } from '@/src/shared/entitlements';

describe('site-wide tier guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('enforces GUEST YouTube search limit (3/hr) by IP when unauthenticated', async () => {
    mockGetUser.mockResolvedValueOnce(null);
    mockResolve.mockResolvedValueOnce({ limits: TIER_LIMITS.GUEST });
    mockCountTry.mockResolvedValueOnce(false);

    const res = await tooMany(new Request('http://localhost/api/import/youtube/search'), 'search');
    expect(res?.status).toBe(429);
    expect(mockCountTry).toHaveBeenCalledWith('import-search', '203.0.113.5', 3);
  });

  it('enforces ELITE YouTube search limit (200/hr) by userId for Elite or Elite+ Family members', async () => {
    mockGetUser.mockResolvedValueOnce({ id: 'u_elite', email: 'elite@undone.dev' });
    mockResolve.mockResolvedValueOnce({ limits: TIER_LIMITS.ELITE });
    mockCountTry.mockResolvedValueOnce(true);

    const res = await tooMany(new Request('http://localhost/api/import/youtube/search'), 'search');
    expect(res).toBeNull();
    expect(mockCountTry).toHaveBeenCalledWith('import-search', 'u_elite', 200);
  });
});
```

---

## Phase 4 — `@undone/notes-mcp` Package & MCP API Routes

### S30 — Create `packages/notes-mcp` manifests & documentation
- **Prerequisites:** None. Targets must not exist.
- **Targets:** `packages/notes-mcp/package.json`, `packages/notes-mcp/tsconfig.json`, `packages/notes-mcp/tsconfig.build.json`, `packages/notes-mcp/LICENSE`, `packages/notes-mcp/README.md`
- **Action:** Create.

`packages/notes-mcp/package.json`:
```json
{
  "name": "@undone/notes-mcp",
  "version": "0.1.0",
  "description": "Zero-cost open-source MCP server for Undone Notes: organize notebooks, write Markdown, compose spatial @undone/canvas boards, manage Kanban & study tasks.",
  "license": "MIT",
  "type": "module",
  "sideEffects": false,
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "bin": {
    "undone-notes-mcp": "./dist/cli.js"
  },
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "scripts": {
    "build": "tsc -p tsconfig.build.json"
  },
  "dependencies": {
    "@undone/canvas": "file:../canvas",
    "zod": "^4.4.3"
  },
  "devDependencies": {
    "@types/node": "^20",
    "typescript": "^5"
  }
}
```

`packages/notes-mcp/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "declaration": true,
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*.ts"]
}
```

`packages/notes-mcp/tsconfig.build.json`:
```json
{
  "extends": "./tsconfig.json",
  "exclude": ["src/**/__tests__/**", "src/**/*.test.ts"]
}
```

`packages/notes-mcp/LICENSE`:
```text
MIT License

Copyright (c) 2026 Undone

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

`packages/notes-mcp/README.md`:
```markdown
# @undone/notes-mcp (MIT)

Model Context Protocol (MCP) server for **Undone Notes**. Connect **Claude Desktop, Claude Code, Antigravity, Cursor, or any MCP agent** to organize notebooks, read/write Markdown notes, compose spatial `@undone/canvas` diagrams & flashcards, manage Kanban boards, and schedule study tasks.

## Modes
1. **Local Directory / Git Mode (`--dir <path>` or `UNDONE_NOTES_DIR`):** `$0` server cost, 100% offline against your cloned `undone-notes` folder.
2. **Cloud GitHub Lease Mode (`--key undone_mcp_...` or `UNDONE_MCP_KEY`):** Fetches a 50-minute GitHub lease from `/api/notes/mcp/lease` and runs all reads/writes/merges directly from your machine against GitHub.
3. **Hosted Streamable HTTP (`POST /api/notes/mcp`):** Available on `Elite` and `Elite+` plans.
```

---

### S31 — Create `@undone/notes-mcp` storage adapters (`types.ts`, `localDirStorage.ts`, `githubLeaseStorage.ts`)
- **Prerequisites:** `S30`. Targets must not exist.
- **Targets:**
  - `packages/notes-mcp/src/storage/types.ts`
  - `packages/notes-mcp/src/storage/localDirStorage.ts`
  - `packages/notes-mcp/src/storage/githubLeaseStorage.ts`
- **Action:** Create.

`packages/notes-mcp/src/storage/types.ts`:
```ts
import { createHash } from 'node:crypto';
import type { CanvasDoc } from '@undone/canvas/core';

export interface McpNotebookRecord {
  id: string;
  title: string;
  description?: string;
  color: string;
  icon?: string;
  favorite: boolean;
  archived: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface McpKanbanColumn {
  id: string;
  title: string;
  order: number;
  color?: string;
}

export interface McpKanbanCard {
  id: string;
  columnId: string;
  title: string;
  description?: string;
  order: number;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  dueDate?: string;
  tags?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface McpCanvasNoteData {
  elements?: unknown[];
  appState?: Record<string, unknown>;
  files?: Record<string, unknown>;
  doc?: CanvasDoc | Record<string, unknown>;
  schemaVersion?: 1 | 2;
  assetFileIds?: string[];
  assetHashes?: Record<string, string>;
}

export interface McpNoteRecord {
  id: string;
  notebookId: string;
  title: string;
  order: number;
  createdAt: string;
  updatedAt: string;
  tags?: string[];
  favorite?: boolean;
  archived?: boolean;
  contentType: 'canvas' | 'kanban' | 'markdown';
  canvasData?: McpCanvasNoteData;
  kanbanData?: { columns: McpKanbanColumn[]; cards: McpKanbanCard[] };
  markdownData?: { markdown: string };
}

export interface McpScheduleTask {
  id: string;
  title: string;
  date: string;
  status: 'completed' | 'pending';
  noteId?: string;
  notebookId?: string;
  category?: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  reminderAt?: string;
  order?: number;
  createdAt: string;
  updatedAt: string;
}

export interface McpManifest {
  manifestVersion: 1;
  workspaceId: string;
  notebooks: Array<{ id: string; path: string; hash: string }>;
  notes: Array<{ id: string; path: string; hash: string; contentType: 'canvas' | 'kanban' | 'markdown' }>;
  assets: Array<{ id: string; path: string; sha256: string; gitSha: string; mimeType?: string }>;
  schedules?: Array<{ id: string; path: string; hash: string }>;
}

export interface WorkspaceSnapshot {
  workspaceId: string;
  commitSha?: string | null;
  manifest: McpManifest;
  notebooks: McpNotebookRecord[];
  notes: McpNoteRecord[];
  schedules: McpScheduleTask[];
}

export interface WorkspaceMutationBatch {
  commitMessage: string;
  upsertNotebooks?: McpNotebookRecord[];
  deleteNotebookIds?: string[];
  upsertNotes?: McpNoteRecord[];
  deleteNoteIds?: string[];
  upsertSchedules?: McpScheduleTask[];
  deleteScheduleIds?: string[];
}

export interface NotesStorageAdapter {
  loadSnapshot(): Promise<WorkspaceSnapshot>;
  commitBatch(batch: WorkspaceMutationBatch): Promise<{ commitSha: string; snapshot: WorkspaceSnapshot }>;
}

export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`).join(',')}}`;
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}
```

`packages/notes-mcp/src/storage/localDirStorage.ts`:
```ts
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  canonicalStringify,
  sha256Hex,
  type McpManifest,
  type McpNotebookRecord,
  type McpNoteRecord,
  type McpScheduleTask,
  type NotesStorageAdapter,
  type WorkspaceMutationBatch,
  type WorkspaceSnapshot,
} from './types.js';

async function readJsonOrNull<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await rename(tmpPath, filePath);
}

export class LocalDirStorage implements NotesStorageAdapter {
  constructor(private readonly rootDir: string, private readonly defaultWorkspaceId = 'local-user') {}

  private rel(p: string): string {
    return path.join(this.rootDir, p);
  }

  async loadSnapshot(): Promise<WorkspaceSnapshot> {
    const manifestPath = this.rel('undone/manifest.json');
    const manifest = (await readJsonOrNull<McpManifest>(manifestPath)) ?? {
      manifestVersion: 1 as const,
      workspaceId: this.defaultWorkspaceId,
      notebooks: [],
      notes: [],
      assets: [],
      schedules: [],
    };

    const notebooks = (
      await Promise.all(manifest.notebooks.map((e) => readJsonOrNull<McpNotebookRecord>(this.rel(e.path))))
    ).filter((x): x is McpNotebookRecord => Boolean(x));

    const notes = (
      await Promise.all(manifest.notes.map((e) => readJsonOrNull<McpNoteRecord>(this.rel(e.path))))
    ).filter((x): x is McpNoteRecord => Boolean(x));

    const schedules = (
      await Promise.all((manifest.schedules ?? []).map((e) => readJsonOrNull<McpScheduleTask>(this.rel(e.path))))
    ).filter((x): x is McpScheduleTask => Boolean(x));

    return {
      workspaceId: manifest.workspaceId,
      commitSha: null,
      manifest,
      notebooks,
      notes,
      schedules,
    };
  }

  async commitBatch(batch: WorkspaceMutationBatch): Promise<{ commitSha: string; snapshot: WorkspaceSnapshot }> {
    const current = await this.loadSnapshot();
    const nbMap = new Map(current.notebooks.map((n) => [n.id, n]));
    const noteMap = new Map(current.notes.map((n) => [n.id, n]));
    const schedMap = new Map(current.schedules.map((s) => [s.id, s]));

    for (const id of batch.deleteNotebookIds ?? []) {
      nbMap.delete(id);
      await rm(this.rel(`undone/notebooks/${id}.json`), { force: true });
    }
    for (const id of batch.deleteNoteIds ?? []) {
      noteMap.delete(id);
      await rm(this.rel(`undone/notes/${id}.json`), { force: true });
    }
    for (const id of batch.deleteScheduleIds ?? []) {
      schedMap.delete(id);
      await rm(this.rel(`undone/schedules/${id}.json`), { force: true });
    }

    for (const nb of batch.upsertNotebooks ?? []) {
      nbMap.set(nb.id, nb);
      await atomicWriteJson(this.rel(`undone/notebooks/${nb.id}.json`), nb);
    }
    for (const note of batch.upsertNotes ?? []) {
      noteMap.set(note.id, note);
      await atomicWriteJson(this.rel(`undone/notes/${note.id}.json`), note);
    }
    for (const sched of batch.upsertSchedules ?? []) {
      schedMap.set(sched.id, sched);
      await atomicWriteJson(this.rel(`undone/schedules/${sched.id}.json`), sched);
    }

    const nextManifest: McpManifest = {
      manifestVersion: 1,
      workspaceId: current.workspaceId,
      notebooks: [...nbMap.values()]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((n) => ({ id: n.id, path: `undone/notebooks/${n.id}.json`, hash: sha256Hex(canonicalStringify(n)) })),
      notes: [...noteMap.values()]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((n) => ({
          id: n.id,
          path: `undone/notes/${n.id}.json`,
          hash: sha256Hex(canonicalStringify(n)),
          contentType: n.contentType,
        })),
      assets: current.manifest.assets,
      schedules: [...schedMap.values()]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((s) => ({ id: s.id, path: `undone/schedules/${s.id}.json`, hash: sha256Hex(canonicalStringify(s)) })),
    };

    await atomicWriteJson(this.rel('undone/manifest.json'), nextManifest);
    return {
      commitSha: sha256Hex(canonicalStringify(nextManifest)),
      snapshot: {
        workspaceId: nextManifest.workspaceId,
        commitSha: null,
        manifest: nextManifest,
        notebooks: [...nbMap.values()],
        notes: [...noteMap.values()],
        schedules: [...schedMap.values()],
      },
    };
  }
}
```

`packages/notes-mcp/src/storage/githubLeaseStorage.ts`:
```ts
import { mergeCanvasDocs } from '@undone/canvas/collab';
import { parseCanvasDoc } from '@undone/canvas/core';
import {
  canonicalStringify,
  sha256Hex,
  type McpManifest,
  type McpNotebookRecord,
  type McpNoteRecord,
  type McpScheduleTask,
  type NotesStorageAdapter,
  type WorkspaceMutationBatch,
  type WorkspaceSnapshot,
} from './types.js';

interface LeasePayload {
  token: string;
  repoFullName: string;
  defaultBranch: string;
  workspaceId: string;
  expiresAt: string;
}

export class GitHubLeaseStorage implements NotesStorageAdapter {
  private lease: LeasePayload | null = null;
  private blobCache = new Map<string, string>();

  constructor(
    private readonly baseUrl: string,
    private readonly mcpKey: string,
  ) {}

  private async getLease(): Promise<LeasePayload> {
    const now = Date.now();
    if (this.lease && new Date(this.lease.expiresAt).getTime() - now > 120_000) {
      return this.lease;
    }
    const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/api/notes/mcp/lease`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.mcpKey}`,
        'Content-Type': 'application/json',
      },
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || `Failed to obtain MCP workspace lease (${res.status})`);
    }
    this.lease = (await res.json()) as LeasePayload;
    return this.lease;
  }

  private async gh<T>(lease: LeasePayload, apiPath: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`https://api.github.com/repos/${lease.repoFullName}${apiPath}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${lease.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const err = new Error(`GitHub API ${res.status}: ${text}`) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    return (await res.json()) as T;
  }

  private async readBlobText(lease: LeasePayload, sha: string): Promise<string> {
    const cached = this.blobCache.get(sha);
    if (cached !== undefined) return cached;
    const blob = await this.gh<{ content: string; encoding: string }>(lease, `/git/blobs/${sha}`);
    const decoded =
      blob.encoding === 'base64'
        ? Buffer.from(blob.content.replaceAll('\n', ''), 'base64').toString('utf8')
        : blob.content;
    if (this.blobCache.size > 1000) this.blobCache.clear();
    this.blobCache.set(sha, decoded);
    return decoded;
  }

  async loadSnapshot(): Promise<WorkspaceSnapshot> {
    const lease = await this.getLease();
    let headSha: string | null = null;
    try {
      const ref = await this.gh<{ object: { sha: string } }>(lease, `/git/ref/heads/${encodeURIComponent(lease.defaultBranch)}`);
      headSha = ref.object.sha;
    } catch (err) {
      if ((err as { status?: number }).status === 404 || (err as { status?: number }).status === 409) {
        headSha = null;
      } else {
        throw err;
      }
    }

    if (!headSha) {
      return {
        workspaceId: lease.workspaceId,
        commitSha: null,
        manifest: { manifestVersion: 1, workspaceId: lease.workspaceId, notebooks: [], notes: [], assets: [], schedules: [] },
        notebooks: [],
        notes: [],
        schedules: [],
      };
    }

    const commit = await this.gh<{ tree: { sha: string } }>(lease, `/git/commits/${headSha}`);
    const tree = await this.gh<{ tree: Array<{ path: string; sha: string; type: string }> }>(
      lease,
      `/git/trees/${commit.tree.sha}?recursive=1`,
    );

    const byPath = new Map(tree.tree.filter((t) => t.type === 'blob').map((t) => [t.path, t.sha]));
    const manifestSha = byPath.get('undone/manifest.json');
    const manifest: McpManifest = manifestSha
      ? (JSON.parse(await this.readBlobText(lease, manifestSha)) as McpManifest)
      : { manifestVersion: 1, workspaceId: lease.workspaceId, notebooks: [], notes: [], assets: [], schedules: [] };

    const notebooks = (
      await Promise.all(
        manifest.notebooks.map(async (e) => {
          const sha = byPath.get(e.path);
          return sha ? (JSON.parse(await this.readBlobText(lease, sha)) as McpNotebookRecord) : null;
        }),
      )
    ).filter((x): x is McpNotebookRecord => Boolean(x));

    const notes = (
      await Promise.all(
        manifest.notes.map(async (e) => {
          const sha = byPath.get(e.path);
          return sha ? (JSON.parse(await this.readBlobText(lease, sha)) as McpNoteRecord) : null;
        }),
      )
    ).filter((x): x is McpNoteRecord => Boolean(x));

    const schedules = (
      await Promise.all(
        (manifest.schedules ?? []).map(async (e) => {
          const sha = byPath.get(e.path);
          return sha ? (JSON.parse(await this.readBlobText(lease, sha)) as McpScheduleTask) : null;
        }),
      )
    ).filter((x): x is McpScheduleTask => Boolean(x));

    return { workspaceId: manifest.workspaceId, commitSha: headSha, manifest, notebooks, notes, schedules };
  }

  async commitBatch(batch: WorkspaceMutationBatch): Promise<{ commitSha: string; snapshot: WorkspaceSnapshot }> {
    const lease = await this.getLease();
    for (let attempt = 0; attempt < 3; attempt++) {
      const current = await this.loadSnapshot();
      const nbMap = new Map(current.notebooks.map((n) => [n.id, n]));
      const noteMap = new Map(current.notes.map((n) => [n.id, n]));
      const schedMap = new Map(current.schedules.map((s) => [s.id, s]));

      const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; content?: string; sha?: null }> = [];

      for (const id of batch.deleteNotebookIds ?? []) {
        nbMap.delete(id);
        treeEntries.push({ path: `undone/notebooks/${id}.json`, mode: '100644', type: 'blob', sha: null });
      }
      for (const id of batch.deleteNoteIds ?? []) {
        noteMap.delete(id);
        treeEntries.push({ path: `undone/notes/${id}.json`, mode: '100644', type: 'blob', sha: null });
      }
      for (const id of batch.deleteScheduleIds ?? []) {
        schedMap.delete(id);
        treeEntries.push({ path: `undone/schedules/${id}.json`, mode: '100644', type: 'blob', sha: null });
      }

      for (const nb of batch.upsertNotebooks ?? []) {
        nbMap.set(nb.id, nb);
        treeEntries.push({ path: `undone/notebooks/${nb.id}.json`, mode: '100644', type: 'blob', content: JSON.stringify(nb, null, 2) });
      }
      for (const note of batch.upsertNotes ?? []) {
        const existing = noteMap.get(note.id);
        let finalNote = note;
        if (
          attempt > 0 &&
          existing?.contentType === 'canvas' &&
          note.contentType === 'canvas' &&
          existing.canvasData?.doc &&
          note.canvasData?.doc
        ) {
          const rParsed = parseCanvasDoc(existing.canvasData.doc);
          const lParsed = parseCanvasDoc(note.canvasData.doc);
          if (rParsed.ok && lParsed.ok) {
            const merged = mergeCanvasDocs(rParsed.doc, lParsed.doc, rParsed.doc);
            finalNote = { ...note, canvasData: { ...note.canvasData, doc: merged.doc, schemaVersion: 2 } };
          }
        }
        noteMap.set(finalNote.id, finalNote);
        treeEntries.push({
          path: `undone/notes/${finalNote.id}.json`,
          mode: '100644',
          type: 'blob',
          content: JSON.stringify(finalNote, null, 2),
        });
      }
      for (const sched of batch.upsertSchedules ?? []) {
        schedMap.set(sched.id, sched);
        treeEntries.push({ path: `undone/schedules/${sched.id}.json`, mode: '100644', type: 'blob', content: JSON.stringify(sched, null, 2) });
      }

      const nextManifest: McpManifest = {
        manifestVersion: 1,
        workspaceId: current.workspaceId,
        notebooks: [...nbMap.values()]
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((n) => ({ id: n.id, path: `undone/notebooks/${n.id}.json`, hash: sha256Hex(canonicalStringify(n)) })),
        notes: [...noteMap.values()]
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((n) => ({
            id: n.id,
            path: `undone/notes/${n.id}.json`,
            hash: sha256Hex(canonicalStringify(n)),
            contentType: n.contentType,
          })),
        assets: current.manifest.assets,
        schedules: [...schedMap.values()]
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((s) => ({ id: s.id, path: `undone/schedules/${s.id}.json`, hash: sha256Hex(canonicalStringify(s)) })),
      };
      treeEntries.push({
        path: 'undone/manifest.json',
        mode: '100644',
        type: 'blob',
        content: JSON.stringify(nextManifest, null, 2),
      });

      const baseCommit = current.commitSha
        ? await this.gh<{ tree: { sha: string } }>(lease, `/git/commits/${current.commitSha}`)
        : null;

      const createdTree = await this.gh<{ sha: string }>(lease, '/git/trees', {
        method: 'POST',
        body: JSON.stringify({
          ...(baseCommit ? { base_tree: baseCommit.tree.sha } : {}),
          tree: treeEntries,
        }),
      });

      const createdCommit = await this.gh<{ sha: string }>(lease, '/git/commits', {
        method: 'POST',
        body: JSON.stringify({
          message: batch.commitMessage,
          tree: createdTree.sha,
          parents: current.commitSha ? [current.commitSha] : [],
        }),
      });

      try {
        if (current.commitSha) {
          await this.gh(lease, `/git/refs/heads/${encodeURIComponent(lease.defaultBranch)}`, {
            method: 'PATCH',
            body: JSON.stringify({ sha: createdCommit.sha, force: false }),
          });
        } else {
          await this.gh(lease, '/git/refs', {
            method: 'POST',
            body: JSON.stringify({ ref: `refs/heads/${lease.defaultBranch}`, sha: createdCommit.sha }),
          });
        }
        return {
          commitSha: createdCommit.sha,
          snapshot: {
            workspaceId: nextManifest.workspaceId,
            commitSha: createdCommit.sha,
            manifest: nextManifest,
            notebooks: [...nbMap.values()],
            notes: [...noteMap.values()],
            schedules: [...schedMap.values()],
          },
        };
      } catch (err) {
        if ((err as { status?: number }).status === 422 && attempt < 2) {
          continue;
        }
        throw err;
      }
    }
    throw new Error('Failed to commit MCP changes after 3 optimistic CAS retries.');
  }
}
```

---

### S32 — Create `@undone/notes-mcp` spatial composer & 10-tool MCP engine
- **Prerequisites:** `S31`. Targets must not exist.
- **Targets:**
  - `packages/notes-mcp/src/canvas/spatialComposer.ts`
  - `packages/notes-mcp/src/tools/index.ts`
- **Action:** Create.

`packages/notes-mcp/src/canvas/spatialComposer.ts`:
```ts
import { randomUUID } from 'node:crypto';
import {
  boundsOf,
  unionOf,
  zOnTop,
  type Box,
  type CanvasDoc,
  type CanvasObject,
  type Op,
} from '@undone/canvas/core';

export interface MindmapBranchInput {
  title: string;
  color?: string;
  children?: string[];
}

export interface FlowchartNodeInput {
  key: string;
  label: string;
  kind?: 'rect' | 'ellipse' | 'diamond';
  color?: string;
}

export interface FlowchartEdgeInput {
  from: string;
  to: string;
  label?: string;
}

export type ComposeLayoutSpec =
  | {
      layout: 'mindmap';
      centerTitle: string;
      branches: MindmapBranchInput[];
    }
  | {
      layout: 'flowchart';
      title?: string;
      nodes: FlowchartNodeInput[];
      edges: FlowchartEdgeInput[];
    }
  | {
      layout: 'flashcard_deck';
      title?: string;
      cards: Array<{ front: string; back: string; mastery?: 'new' | 'learning' | 'mastered' }>;
    }
  | {
      layout: 'study_board';
      title: string;
      markdown: string;
      tasks: Array<{ title: string; items: string[] }>;
    }
  | {
      layout: 'auto_tidy_grid';
      columns?: number;
      gap?: number;
    };

function makeStroke(color = '#38bdf8') {
  return { color, width: 2, style: 'solid' as const, sketch: 1 };
}

function makeConnector(
  id: string,
  z: number,
  from: CanvasObject,
  to: CanvasObject,
  label = '',
  color = '#94a3b8',
): CanvasObject {
  const sx = from.x + from.w / 2;
  const sy = from.y + from.h / 2;
  const ex = to.x + to.w / 2;
  const ey = to.y + to.h / 2;
  const minX = Math.min(sx, ex);
  const minY = Math.min(sy, ey);
  return {
    id,
    type: 'connector',
    x: minX,
    y: minY,
    w: Math.max(1, Math.abs(ex - sx)),
    h: Math.max(1, Math.abs(ey - sy)),
    rotation: 0,
    z,
    parentId: null,
    locked: false,
    opacity: 1,
    meta: {},
    points: [
      [sx - minX, sy - minY],
      [ex - minX, ey - minY],
    ],
    start: { bind: from.id, head: 'none' },
    end: { bind: to.id, head: 'arrow' },
    stroke: makeStroke(color),
    label,
  };
}

export function compileSpatialLayout(doc: CanvasDoc, spec: ComposeLayoutSpec): { ops: Op[]; createdIds: string[] } {
  const existingBoxes = Object.values(doc.objects).map(boundsOf);
  const existingUnion: Box | null = unionOf(existingBoxes);
  const originX = existingUnion ? Math.round(existingUnion.x + existingUnion.w + 96) : 80;
  const originY = existingUnion ? Math.round(existingUnion.y) : 80;
  let nextZ = zOnTop(doc);

  const ops: Op[] = [];
  const createdIds: string[] = [];

  if (spec.layout === 'auto_tidy_grid') {
    const cols = Math.max(1, spec.columns ?? 3);
    const gap = Math.max(16, spec.gap ?? 32);
    const items = Object.values(doc.objects)
      .filter((o) => o.type !== 'connector' && !o.parentId)
      .sort((a, b) => a.y - b.y || a.x - b.x);
    let cursorX = 80;
    let cursorY = 80;
    let rowHeight = 0;
    items.forEach((obj, idx) => {
      if (idx > 0 && idx % cols === 0) {
        cursorX = 80;
        cursorY += rowHeight + gap;
        rowHeight = 0;
      }
      ops.push({ op: 'patch', id: obj.id, set: { x: cursorX, y: cursorY } });
      cursorX += obj.w + gap;
      rowHeight = Math.max(rowHeight, obj.h);
    });
    return { ops, createdIds };
  }

  if (spec.layout === 'mindmap') {
    const centerId = randomUUID();
    const center: CanvasObject = {
      id: centerId,
      type: 'shape',
      kind: 'ellipse',
      x: originX + 260,
      y: originY + Math.max(120, spec.branches.length * 70),
      w: 220,
      h: 96,
      rotation: 0,
      z: nextZ++,
      parentId: null,
      locked: false,
      opacity: 1,
      meta: {},
      stroke: makeStroke('#c084fc'),
      fill: 'rgba(15, 23, 42, 0.92)',
      label: spec.centerTitle,
    };
    ops.push({ op: 'put', object: center });
    createdIds.push(centerId);

    spec.branches.forEach((branch, i) => {
      const bId = randomUUID();
      const bY = originY + i * 160;
      const bX = originX + 580;
      const color = branch.color ?? '#38bdf8';
      const bObj: CanvasObject = {
        id: bId,
        type: 'shape',
        kind: 'rect',
        x: bX,
        y: bY,
        w: 210,
        h: 70,
        rotation: 0,
        z: nextZ++,
        parentId: null,
        locked: false,
        opacity: 1,
        meta: {},
        stroke: makeStroke(color),
        fill: 'rgba(15, 23, 42, 0.88)',
        label: branch.title,
      };
      ops.push({ op: 'put', object: bObj });
      createdIds.push(bId);

      const connId = randomUUID();
      ops.push({ op: 'put', object: makeConnector(connId, nextZ++, center, bObj, '', color) });
      createdIds.push(connId);

      (branch.children ?? []).forEach((child, ci) => {
        const cId = randomUUID();
        const cObj: CanvasObject = {
          id: cId,
          type: 'shape',
          kind: 'rect',
          x: bX + 270,
          y: bY + ci * 56,
          w: 190,
          h: 44,
          rotation: 0,
          z: nextZ++,
          parentId: null,
          locked: false,
          opacity: 1,
          meta: {},
          stroke: makeStroke('#94a3b8'),
          fill: 'rgba(30, 41, 59, 0.85)',
          label: child,
        };
        ops.push({ op: 'put', object: cObj });
        createdIds.push(cId);
        const childConn = randomUUID();
        ops.push({ op: 'put', object: makeConnector(childConn, nextZ++, bObj, cObj, '', '#64748b') });
        createdIds.push(childConn);
      });
    });
    return { ops, createdIds };
  }

  if (spec.layout === 'flowchart') {
    const cols = Math.max(1, Math.ceil(Math.sqrt(spec.nodes.length)));
    const nodeMap = new Map<string, CanvasObject>();
    spec.nodes.forEach((n, i) => {
      const id = randomUUID();
      const obj: CanvasObject = {
        id,
        type: 'shape',
        kind: n.kind ?? 'rect',
        x: originX + (i % cols) * 280,
        y: originY + Math.floor(i / cols) * 150,
        w: 200,
        h: 76,
        rotation: 0,
        z: nextZ++,
        parentId: null,
        locked: false,
        opacity: 1,
        meta: { flowKey: n.key },
        stroke: makeStroke(n.color ?? '#38bdf8'),
        fill: 'rgba(15, 23, 42, 0.9)',
        label: n.label,
      };
      nodeMap.set(n.key, obj);
      ops.push({ op: 'put', object: obj });
      createdIds.push(id);
    });
    for (const edge of spec.edges) {
      const from = nodeMap.get(edge.from);
      const to = nodeMap.get(edge.to);
      if (!from || !to) continue;
      const cid = randomUUID();
      ops.push({ op: 'put', object: makeConnector(cid, nextZ++, from, to, edge.label ?? '') });
      createdIds.push(cid);
    }
    return { ops, createdIds };
  }

  if (spec.layout === 'flashcard_deck') {
    const cols = 2;
    spec.cards.forEach((card, i) => {
      const id = randomUUID();
      const obj: CanvasObject = {
        id,
        type: 'block',
        blockType: 'undone:flashcard',
        x: originX + (i % cols) * 344,
        y: originY + Math.floor(i / cols) * 214,
        w: 320,
        h: 190,
        rotation: 0,
        z: nextZ++,
        parentId: null,
        locked: false,
        opacity: 1,
        meta: {},
        props: {
          front: card.front,
          back: card.back,
          mastery: card.mastery ?? 'new',
          flipped: false,
        },
      };
      ops.push({ op: 'put', object: obj });
      createdIds.push(id);
    });
    return { ops, createdIds };
  }

  // study_board
  const mdId = randomUUID();
  ops.push({
    op: 'put',
    object: {
      id: mdId,
      type: 'block',
      blockType: 'undone:markdown',
      x: originX,
      y: originY,
      w: 400,
      h: 280,
      rotation: 0,
      z: nextZ++,
      parentId: null,
      locked: false,
      opacity: 1,
      meta: {},
      props: { title: spec.title, markdown: spec.markdown },
    },
  });
  createdIds.push(mdId);

  spec.tasks.forEach((taskGroup, i) => {
    const kbId = randomUUID();
    ops.push({
      op: 'put',
      object: {
        id: kbId,
        type: 'block',
        blockType: 'undone:mini-kanban',
        x: originX + 430,
        y: originY + i * 280,
        w: 380,
        h: 250,
        rotation: 0,
        z: nextZ++,
        parentId: null,
        locked: false,
        opacity: 1,
        meta: {},
        props: {
          title: taskGroup.title,
          columns: [
            {
              id: 'todo',
              title: 'To Do',
              items: taskGroup.items.map((text, idx) => ({ id: `${kbId}_${idx}`, text, done: false })),
            },
            { id: 'done', title: 'Done', items: [] },
          ],
        },
      },
    });
    createdIds.push(kbId);
  });

  return { ops, createdIds };
}
```

`packages/notes-mcp/src/tools/index.ts`:
```ts
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { docToMarkdown } from '@undone/canvas/blocks';
import { applyOps, emptyDoc, parseCanvasDoc, type CanvasDoc, type Op } from '@undone/canvas/core';
import type { McpNoteRecord, McpNotebookRecord, McpScheduleTask, NotesStorageAdapter } from '../storage/types.js';
import { compileSpatialLayout } from '../canvas/spatialComposer.js';

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'list_workspace_overview',
    description: 'List notebooks, note metadata, tags, and pending schedule tasks.',
    inputSchema: {
      type: 'object',
      properties: {
        includeArchived: { type: 'boolean', default: false },
      },
    },
  },
  {
    name: 'search_notes',
    description: 'Search across note titles, tags, markdown text, kanban cards, and canvas blocks/shapes.',
    inputSchema: {
      type: 'object',
      required: ['query'],
      properties: {
        query: { type: 'string' },
        notebookId: { type: 'string' },
        limit: { type: 'number', default: 20 },
      },
    },
  },
  {
    name: 'read_note',
    description: 'Read a note in full: Markdown projection plus structured canvas objects or kanban columns/cards.',
    inputSchema: {
      type: 'object',
      required: ['noteId'],
      properties: { noteId: { type: 'string' } },
    },
  },
  {
    name: 'manage_notebooks',
    description: 'Create, rename, recolor, favorite, archive, or restore notebooks.',
    inputSchema: {
      type: 'object',
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['create', 'update', 'archive', 'restore'] },
        notebookId: { type: 'string' },
        title: { type: 'string' },
        description: { type: 'string' },
        color: { type: 'string' },
        favorite: { type: 'boolean' },
      },
    },
  },
  {
    name: 'organize_notes',
    description: 'Create, rename, move between notebooks, tag, favorite, archive, restore, or duplicate notes.',
    inputSchema: {
      type: 'object',
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['create', 'update', 'move', 'archive', 'restore', 'duplicate'] },
        noteId: { type: 'string' },
        notebookId: { type: 'string' },
        title: { type: 'string' },
        contentType: { type: 'string', enum: ['canvas', 'kanban', 'markdown'] },
        tags: { type: 'array', items: { type: 'string' } },
        favorite: { type: 'boolean' },
      },
    },
  },
  {
    name: 'write_markdown_note',
    description: 'Create, replace, or append sections on markdown notes or undone:markdown canvas blocks.',
    inputSchema: {
      type: 'object',
      required: ['markdown'],
      properties: {
        noteId: { type: 'string' },
        notebookId: { type: 'string' },
        title: { type: 'string' },
        markdown: { type: 'string' },
        mode: { type: 'string', enum: ['replace', 'append'], default: 'replace' },
      },
    },
  },
  {
    name: 'edit_canvas_ops',
    description: 'Apply validated @undone/canvas Op[] mutations to a canvas note.',
    inputSchema: {
      type: 'object',
      required: ['noteId', 'ops'],
      properties: {
        noteId: { type: 'string' },
        ops: { type: 'array', items: { type: 'object' } },
      },
    },
  },
  {
    name: 'compose_canvas_layout',
    description: 'Compile mindmap, flowchart, flashcard_deck, study_board, or auto_tidy_grid into clean spatial canvas objects.',
    inputSchema: {
      type: 'object',
      required: ['noteId', 'spec'],
      properties: {
        noteId: { type: 'string' },
        spec: { type: 'object' },
      },
    },
  },
  {
    name: 'manage_kanban_board',
    description: 'Add/rename/delete columns and add/update/move/delete cards on a kanban note.',
    inputSchema: {
      type: 'object',
      required: ['noteId', 'action'],
      properties: {
        noteId: { type: 'string' },
        action: { type: 'string', enum: ['add_column', 'rename_column', 'delete_column', 'add_card', 'update_card', 'move_card', 'delete_card'] },
        columnId: { type: 'string' },
        targetColumnId: { type: 'string' },
        cardId: { type: 'string' },
        title: { type: 'string' },
        description: { type: 'string' },
        priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
        tags: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  {
    name: 'manage_schedule_tasks',
    description: 'List, create, complete, reopen, reschedule, or delete study schedule tasks.',
    inputSchema: {
      type: 'object',
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['list', 'create', 'complete', 'reopen', 'delete'] },
        taskId: { type: 'string' },
        title: { type: 'string' },
        date: { type: 'string' },
        noteId: { type: 'string' },
        notebookId: { type: 'string' },
        priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
      },
    },
  },
];

function extractNoteText(note: McpNoteRecord): string {
  if (note.contentType === 'markdown') return note.markdownData?.markdown ?? '';
  if (note.contentType === 'kanban') {
    const cols = note.kanbanData?.columns ?? [];
    const cards = note.kanbanData?.cards ?? [];
    return cols
      .map((c) => `## ${c.title}\n${cards.filter((k) => k.columnId === c.id).map((k) => `- ${k.title}: ${k.description ?? ''}`).join('\n')}`)
      .join('\n\n');
  }
  if (note.canvasData?.doc) {
    const parsed = parseCanvasDoc(note.canvasData.doc);
    if (parsed.ok) return docToMarkdown(parsed.doc);
  }
  return '';
}

function getCanvasDocFromNote(note: McpNoteRecord): CanvasDoc {
  if (note.canvasData?.doc) {
    const parsed = parseCanvasDoc(note.canvasData.doc);
    if (parsed.ok) return parsed.doc;
  }
  return emptyDoc();
}

export async function executeMcpTool(
  storage: NotesStorageAdapter,
  name: string,
  rawArgs: unknown,
): Promise<unknown> {
  const args = (rawArgs && typeof rawArgs === 'object' ? rawArgs : {}) as Record<string, unknown>;
  const now = new Date().toISOString();

  if (name === 'list_workspace_overview') {
    const snap = await storage.loadSnapshot();
    const includeArchived = Boolean(args.includeArchived);
    const notebooks = snap.notebooks.filter((n) => includeArchived || !n.archived);
    const notes = snap.notes
      .filter((n) => includeArchived || !n.archived)
      .map((n) => ({
        id: n.id,
        notebookId: n.notebookId,
        title: n.title,
        contentType: n.contentType,
        tags: n.tags ?? [],
        favorite: Boolean(n.favorite),
        archived: Boolean(n.archived),
        updatedAt: n.updatedAt,
      }));
    return {
      workspaceId: snap.workspaceId,
      notebooks,
      notes,
      pendingTasks: snap.schedules.filter((s) => s.status === 'pending'),
    };
  }

  if (name === 'search_notes') {
    const q = z.string().min(1).parse(args.query).toLowerCase();
    const nbFilter = typeof args.notebookId === 'string' ? args.notebookId : null;
    const limit = typeof args.limit === 'number' ? Math.min(50, Math.max(1, args.limit)) : 20;
    const snap = await storage.loadSnapshot();
    const hits = snap.notes
      .filter((n) => !n.archived && (!nbFilter || n.notebookId === nbFilter))
      .map((n) => {
        const body = extractNoteText(n);
        const hay = `${n.title}\n${(n.tags ?? []).join(' ')}\n${body}`.toLowerCase();
        const idx = hay.indexOf(q);
        if (idx < 0) return null;
        return {
          id: n.id,
          notebookId: n.notebookId,
          title: n.title,
          contentType: n.contentType,
          excerpt: body.slice(0, 220),
          score: idx === 0 ? 100 : 100 / (1 + idx),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
    return { query: q, results: hits };
  }

  if (name === 'read_note') {
    const noteId = z.string().min(1).parse(args.noteId);
    const snap = await storage.loadSnapshot();
    const note = snap.notes.find((n) => n.id === noteId);
    if (!note) throw new Error(`Note not found: ${noteId}`);
    return {
      note: {
        id: note.id,
        notebookId: note.notebookId,
        title: note.title,
        contentType: note.contentType,
        tags: note.tags ?? [],
        favorite: Boolean(note.favorite),
        archived: Boolean(note.archived),
        updatedAt: note.updatedAt,
      },
      markdown: extractNoteText(note),
      ...(note.contentType === 'canvas' ? { doc: getCanvasDocFromNote(note) } : {}),
      ...(note.contentType === 'kanban' ? { kanbanData: note.kanbanData } : {}),
    };
  }

  if (name === 'manage_notebooks') {
    const action = z.enum(['create', 'update', 'archive', 'restore']).parse(args.action);
    const snap = await storage.loadSnapshot();
    if (action === 'create') {
      const nb: McpNotebookRecord = {
        id: `nb_${randomUUID().slice(0, 8)}`,
        title: z.string().min(1).max(120).parse(args.title),
        ...(typeof args.description === 'string' ? { description: args.description } : {}),
        color: typeof args.color === 'string' ? args.color : '#38bdf8',
        favorite: Boolean(args.favorite),
        archived: false,
        order: snap.notebooks.length,
        createdAt: now,
        updatedAt: now,
      };
      await storage.commitBatch({ commitMessage: `mcp: create notebook ${nb.title}`, upsertNotebooks: [nb] });
      return { ok: true, notebook: nb };
    }
    const id = z.string().min(1).parse(args.notebookId);
    const existing = snap.notebooks.find((n) => n.id === id);
    if (!existing) throw new Error(`Notebook not found: ${id}`);
    const updated: McpNotebookRecord = {
      ...existing,
      ...(typeof args.title === 'string' ? { title: args.title.slice(0, 120) } : {}),
      ...(typeof args.description === 'string' ? { description: args.description } : {}),
      ...(typeof args.color === 'string' ? { color: args.color } : {}),
      ...(typeof args.favorite === 'boolean' ? { favorite: args.favorite } : {}),
      archived: action === 'archive' ? true : action === 'restore' ? false : existing.archived,
      updatedAt: now,
    };
    await storage.commitBatch({ commitMessage: `mcp: ${action} notebook ${updated.title}`, upsertNotebooks: [updated] });
    return { ok: true, notebook: updated };
  }

  if (name === 'organize_notes') {
    const action = z.enum(['create', 'update', 'move', 'archive', 'restore', 'duplicate']).parse(args.action);
    const snap = await storage.loadSnapshot();
    if (action === 'create') {
      const notebookId = typeof args.notebookId === 'string' ? args.notebookId : snap.notebooks[0]?.id ?? 'default';
      const contentType = z.enum(['canvas', 'kanban', 'markdown']).default('canvas').parse(args.contentType);
      const note: McpNoteRecord = {
        id: `note_${randomUUID().slice(0, 10)}`,
        notebookId,
        title: typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'Untitled Note',
        order: snap.notes.filter((n) => n.notebookId === notebookId).length,
        createdAt: now,
        updatedAt: now,
        tags: Array.isArray(args.tags) ? args.tags.map(String) : [],
        favorite: Boolean(args.favorite),
        archived: false,
        contentType,
        ...(contentType === 'canvas' ? { canvasData: { doc: emptyDoc(), schemaVersion: 2 } } : {}),
        ...(contentType === 'kanban'
          ? {
              kanbanData: {
                columns: [
                  { id: 'todo', title: 'To Do', order: 0 },
                  { id: 'in-progress', title: 'In Progress', order: 1 },
                  { id: 'review', title: 'Review', order: 2 },
                  { id: 'done', title: 'Done', order: 3 },
                ],
                cards: [],
              },
            }
          : {}),
        ...(contentType === 'markdown' ? { markdownData: { markdown: '' } } : {}),
      };
      await storage.commitBatch({ commitMessage: `mcp: create note ${note.title}`, upsertNotes: [note] });
      return { ok: true, note };
    }
    const noteId = z.string().min(1).parse(args.noteId);
    const existing = snap.notes.find((n) => n.id === noteId);
    if (!existing) throw new Error(`Note not found: ${noteId}`);
    if (action === 'duplicate') {
      const copy: McpNoteRecord = {
        ...structuredClone(existing),
        id: `note_${randomUUID().slice(0, 10)}`,
        title: `${existing.title} copy`,
        createdAt: now,
        updatedAt: now,
      };
      await storage.commitBatch({ commitMessage: `mcp: duplicate note ${existing.title}`, upsertNotes: [copy] });
      return { ok: true, note: copy };
    }
    const updated: McpNoteRecord = {
      ...existing,
      ...(typeof args.notebookId === 'string' ? { notebookId: args.notebookId } : {}),
      ...(typeof args.title === 'string' ? { title: args.title } : {}),
      ...(Array.isArray(args.tags) ? { tags: args.tags.map(String) } : {}),
      ...(typeof args.favorite === 'boolean' ? { favorite: args.favorite } : {}),
      archived: action === 'archive' ? true : action === 'restore' ? false : existing.archived,
      updatedAt: now,
    };
    await storage.commitBatch({ commitMessage: `mcp: ${action} note ${updated.title}`, upsertNotes: [updated] });
    return { ok: true, note: updated };
  }

  if (name === 'write_markdown_note') {
    const markdown = z.string().parse(args.markdown);
    const mode = args.mode === 'append' ? 'append' : 'replace';
    const snap = await storage.loadSnapshot();
    const existing = typeof args.noteId === 'string' ? snap.notes.find((n) => n.id === args.noteId) : undefined;
    if (!existing) {
      const notebookId = typeof args.notebookId === 'string' ? args.notebookId : snap.notebooks[0]?.id ?? 'default';
      const note: McpNoteRecord = {
        id: `note_${randomUUID().slice(0, 10)}`,
        notebookId,
        title: typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'Untitled Note',
        order: snap.notes.length,
        createdAt: now,
        updatedAt: now,
        contentType: 'markdown',
        markdownData: { markdown },
      };
      await storage.commitBatch({ commitMessage: `mcp: write markdown note ${note.title}`, upsertNotes: [note] });
      return { ok: true, noteId: note.id };
    }
    if (existing.contentType === 'markdown') {
      const nextMd = mode === 'append' && existing.markdownData?.markdown ? `${existing.markdownData.markdown}\n\n${markdown}` : markdown;
      const updated: McpNoteRecord = {
        ...existing,
        ...(typeof args.title === 'string' ? { title: args.title } : {}),
        markdownData: { markdown: nextMd },
        updatedAt: now,
      };
      await storage.commitBatch({ commitMessage: `mcp: update markdown ${updated.title}`, upsertNotes: [updated] });
      return { ok: true, noteId: updated.id };
    }
    if (existing.contentType === 'canvas') {
      const doc = getCanvasDocFromNote(existing);
      const mdBlock = Object.values(doc.objects).find((o) => o.type === 'block' && o.blockType === 'undone:markdown');
      const ops: Op[] = mdBlock && mdBlock.type === 'block'
        ? [
            {
              op: 'patch',
              id: mdBlock.id,
              set: {
                props: {
                  ...mdBlock.props,
                  title: typeof args.title === 'string' ? args.title : mdBlock.props.title,
                  markdown:
                    mode === 'append' && typeof mdBlock.props.markdown === 'string' && mdBlock.props.markdown
                      ? `${mdBlock.props.markdown}\n\n${markdown}`
                      : markdown,
                },
              },
            },
          ]
        : [
            {
              op: 'put',
              object: {
                id: randomUUID(),
                type: 'block',
                blockType: 'undone:markdown',
                x: 80,
                y: 80,
                w: 420,
                h: 280,
                rotation: 0,
                z: 1,
                parentId: null,
                locked: false,
                opacity: 1,
                meta: {},
                props: { title: typeof args.title === 'string' ? args.title : existing.title, markdown },
              },
            },
          ];
      const nextDoc = applyOps(doc, ops).doc;
      const updated: McpNoteRecord = {
        ...existing,
        canvasData: { ...existing.canvasData, doc: nextDoc, schemaVersion: 2 },
        updatedAt: now,
      };
      await storage.commitBatch({ commitMessage: `mcp: write markdown block in ${updated.title}`, upsertNotes: [updated] });
      return { ok: true, noteId: updated.id };
    }
    throw new Error('Target note is a kanban board; use manage_kanban_board instead.');
  }

  if (name === 'edit_canvas_ops') {
    const noteId = z.string().min(1).parse(args.noteId);
    const ops = z.array(z.record(z.string(), z.unknown())).parse(args.ops) as unknown as Op[];
    const snap = await storage.loadSnapshot();
    const existing = snap.notes.find((n) => n.id === noteId);
    if (!existing || existing.contentType !== 'canvas') throw new Error(`Canvas note not found: ${noteId}`);
    const doc = getCanvasDocFromNote(existing);
    const applied = applyOps(doc, ops);
    const validated = parseCanvasDoc(applied.doc);
    if (!validated.ok) throw new Error(`Invalid canvas doc after ops: ${validated.error}`);
    const updated: McpNoteRecord = {
      ...existing,
      canvasData: { ...existing.canvasData, doc: validated.doc, schemaVersion: 2 },
      updatedAt: now,
    };
    await storage.commitBatch({ commitMessage: `mcp: edit canvas ${updated.title}`, upsertNotes: [updated] });
    return { ok: true, appliedCount: applied.applied.length, objectCount: Object.keys(validated.doc.objects).length };
  }

  if (name === 'compose_canvas_layout') {
    const noteId = z.string().min(1).parse(args.noteId);
    const snap = await storage.loadSnapshot();
    const existing = snap.notes.find((n) => n.id === noteId);
    if (!existing || existing.contentType !== 'canvas') throw new Error(`Canvas note not found: ${noteId}`);
    const doc = getCanvasDocFromNote(existing);
    const compiled = compileSpatialLayout(doc, args.spec as Parameters<typeof compileSpatialLayout>[1]);
    const nextDoc = applyOps(doc, compiled.ops).doc;
    const updated: McpNoteRecord = {
      ...existing,
      canvasData: { ...existing.canvasData, doc: nextDoc, schemaVersion: 2 },
      updatedAt: now,
    };
    await storage.commitBatch({ commitMessage: `mcp: compose layout in ${updated.title}`, upsertNotes: [updated] });
    return { ok: true, createdIds: compiled.createdIds, opCount: compiled.ops.length };
  }

  if (name === 'manage_kanban_board') {
    const noteId = z.string().min(1).parse(args.noteId);
    const action = z.enum(['add_column', 'rename_column', 'delete_column', 'add_card', 'update_card', 'move_card', 'delete_card']).parse(args.action);
    const snap = await storage.loadSnapshot();
    const existing = snap.notes.find((n) => n.id === noteId);
    if (!existing || existing.contentType !== 'kanban') throw new Error(`Kanban note not found: ${noteId}`);
    const columns = [...(existing.kanbanData?.columns ?? [])];
    const cards = [...(existing.kanbanData?.cards ?? [])];

    if (action === 'add_column') {
      columns.push({ id: `col_${randomUUID().slice(0, 6)}`, title: z.string().min(1).parse(args.title), order: columns.length });
    } else if (action === 'rename_column') {
      const col = columns.find((c) => c.id === args.columnId);
      if (!col) throw new Error('Column not found');
      col.title = z.string().min(1).parse(args.title);
    } else if (action === 'delete_column') {
      if (columns.length <= 1) throw new Error('Cannot delete the last column');
      const idx = columns.findIndex((c) => c.id === args.columnId);
      if (idx >= 0) columns.splice(idx, 1);
    } else if (action === 'add_card') {
      const colId = typeof args.columnId === 'string' ? args.columnId : columns[0]?.id;
      if (!colId) throw new Error('No column available');
      cards.push({
        id: `card_${randomUUID().slice(0, 8)}`,
        columnId: colId,
        title: z.string().min(1).parse(args.title),
        ...(typeof args.description === 'string' ? { description: args.description } : {}),
        ...(typeof args.priority === 'string' ? { priority: args.priority as 'low' | 'medium' | 'high' | 'urgent' } : {}),
        ...(Array.isArray(args.tags) ? { tags: args.tags.map(String) } : {}),
        order: cards.filter((c) => c.columnId === colId).length,
        createdAt: now,
        updatedAt: now,
      });
    } else if (action === 'update_card') {
      const card = cards.find((c) => c.id === args.cardId);
      if (!card) throw new Error('Card not found');
      if (typeof args.title === 'string') card.title = args.title;
      if (typeof args.description === 'string') card.description = args.description;
      if (typeof args.priority === 'string') card.priority = args.priority as 'low' | 'medium' | 'high' | 'urgent';
      if (Array.isArray(args.tags)) card.tags = args.tags.map(String);
      card.updatedAt = now;
    } else if (action === 'move_card') {
      const card = cards.find((c) => c.id === args.cardId);
      const targetColId = z.string().min(1).parse(args.targetColumnId);
      if (!card || !columns.some((c) => c.id === targetColId)) throw new Error('Card or target column not found');
      card.columnId = targetColId;
      card.order = cards.filter((c) => c.columnId === targetColId).length;
      card.updatedAt = now;
    } else if (action === 'delete_card') {
      const idx = cards.findIndex((c) => c.id === args.cardId);
      if (idx >= 0) cards.splice(idx, 1);
    }

    const updated: McpNoteRecord = { ...existing, kanbanData: { columns, cards }, updatedAt: now };
    await storage.commitBatch({ commitMessage: `mcp: kanban ${action} on ${updated.title}`, upsertNotes: [updated] });
    return { ok: true, columnCount: columns.length, cardCount: cards.length };
  }

  if (name === 'manage_schedule_tasks') {
    const action = z.enum(['list', 'create', 'complete', 'reopen', 'delete']).parse(args.action);
    const snap = await storage.loadSnapshot();
    if (action === 'list') {
      return { tasks: snap.schedules };
    }
    if (action === 'create') {
      const task: McpScheduleTask = {
        id: `task_${randomUUID().slice(0, 8)}`,
        title: z.string().min(1).parse(args.title),
        date: typeof args.date === 'string' ? args.date : now.slice(0, 10),
        status: 'pending',
        ...(typeof args.noteId === 'string' ? { noteId: args.noteId } : {}),
        ...(typeof args.notebookId === 'string' ? { notebookId: args.notebookId } : {}),
        ...(typeof args.priority === 'string' ? { priority: args.priority as 'low' | 'medium' | 'high' | 'urgent' } : {}),
        createdAt: now,
        updatedAt: now,
      };
      await storage.commitBatch({ commitMessage: `mcp: create task ${task.title}`, upsertSchedules: [task] });
      return { ok: true, task };
    }
    const taskId = z.string().min(1).parse(args.taskId);
    if (action === 'delete') {
      await storage.commitBatch({ commitMessage: `mcp: delete task ${taskId}`, deleteScheduleIds: [taskId] });
      return { ok: true };
    }
    const existing = snap.schedules.find((s) => s.id === taskId);
    if (!existing) throw new Error(`Task not found: ${taskId}`);
    const updated: McpScheduleTask = {
      ...existing,
      status: action === 'complete' ? 'completed' : 'pending',
      updatedAt: now,
    };
    await storage.commitBatch({ commitMessage: `mcp: ${action} task ${updated.title}`, upsertSchedules: [updated] });
    return { ok: true, task: updated };
  }

  throw new Error(`Unknown MCP tool: ${name}`);
}
```

---

### S33 — Create JSON-RPC 2.0 protocol server, barrel export, and `stdio` CLI (`jsonRpcServer.ts`, `index.ts`, `cli.ts`)
- **Prerequisites:** `S32`. Targets must not exist.
- **Targets:**
  - `packages/notes-mcp/src/protocol/jsonRpcServer.ts`
  - `packages/notes-mcp/src/index.ts`
  - `packages/notes-mcp/src/cli.ts`
- **Action:** Create.

`packages/notes-mcp/src/protocol/jsonRpcServer.ts`:
```ts
import type { NotesStorageAdapter } from '../storage/types.js';
import { executeMcpTool, MCP_TOOLS } from '../tools/index.js';

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

const PROMPTS = [
  {
    name: 'organize-messy-notes',
    description: 'Audit notebooks and notes, suggest clean folder structure, tags, and deduplication.',
  },
  {
    name: 'turn-note-into-flashcards',
    description: 'Read a note and compile active-recall flashcards onto the canvas via compose_canvas_layout.',
  },
  {
    name: 'build-concept-map',
    description: 'Synthesize a note into a spatial mindmap or flowchart on the canvas.',
  },
  {
    name: 'weekly-study-plan',
    description: 'Turn pending Kanban cards and notes into prioritized schedule tasks.',
  },
];

export async function handleJsonRpcMessage(
  storage: NotesStorageAdapter,
  msg: JsonRpcRequest,
): Promise<JsonRpcResponse | null> {
  const id = msg.id ?? null;
  if (msg.method === 'notifications/initialized' || msg.id === undefined) {
    return null;
  }

  try {
    switch (msg.method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: { tools: {}, resources: {}, prompts: {} },
            serverInfo: { name: '@undone/notes-mcp', version: '0.1.0' },
          },
        };
      case 'ping':
        return { jsonrpc: '2.0', id, result: {} };
      case 'tools/list':
        return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
      case 'tools/call': {
        const name = String(msg.params?.name ?? '');
        const data = await executeMcpTool(storage, name, msg.params?.arguments ?? {});
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
          },
        };
      }
      case 'resources/list':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            resources: [
              { uri: 'undone://workspace/overview', name: 'Workspace Overview', mimeType: 'application/json' },
            ],
          },
        };
      case 'resources/read': {
        const uri = String(msg.params?.uri ?? '');
        if (uri === 'undone://workspace/overview') {
          const data = await executeMcpTool(storage, 'list_workspace_overview', {});
          return {
            jsonrpc: '2.0',
            id,
            result: { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }] },
          };
        }
        if (uri.startsWith('undone://note/')) {
          const noteId = uri.slice('undone://note/'.length);
          const data = await executeMcpTool(storage, 'read_note', { noteId });
          return {
            jsonrpc: '2.0',
            id,
            result: { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }] },
          };
        }
        return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown resource URI: ${uri}` } };
      }
      case 'prompts/list':
        return { jsonrpc: '2.0', id, result: { prompts: PROMPTS } };
      case 'prompts/get': {
        const name = String(msg.params?.name ?? '');
        const prompt = PROMPTS.find((p) => p.name === name);
        if (!prompt) return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown prompt: ${name}` } };
        return {
          jsonrpc: '2.0',
          id,
          result: {
            description: prompt.description,
            messages: [
              {
                role: 'user',
                content: { type: 'text', text: `${prompt.description} Start by calling list_workspace_overview.` },
              },
            ],
          },
        };
      }
      default:
        return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${msg.method}` } };
    }
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32000, message: err instanceof Error ? err.message : 'MCP execution error' },
    };
  }
}
```

`packages/notes-mcp/src/index.ts`:
```ts
export * from './storage/types.js';
export * from './storage/localDirStorage.js';
export * from './storage/githubLeaseStorage.js';
export * from './canvas/spatialComposer.js';
export * from './tools/index.js';
export * from './protocol/jsonRpcServer.js';
```

`packages/notes-mcp/src/cli.ts`:
```ts
#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { LocalDirStorage } from './storage/localDirStorage.js';
import { GitHubLeaseStorage } from './storage/githubLeaseStorage.js';
import { handleJsonRpcMessage, type JsonRpcRequest } from './protocol/jsonRpcServer.js';

function argValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

const dir = argValue('--dir') ?? process.env.UNDONE_NOTES_DIR;
const mcpKey = argValue('--key') ?? process.env.UNDONE_MCP_KEY;
const baseUrl = argValue('--url') ?? process.env.UNDONE_URL ?? 'https://www.undone.one';

if (!dir && !mcpKey) {
  console.error('Usage: undone-notes-mcp --dir <path> | --key <undone_mcp_...> [--url https://www.undone.one]');
  process.exit(1);
}

const storage = dir ? new LocalDirStorage(dir) : new GitHubLeaseStorage(baseUrl, mcpKey!);

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  void (async () => {
    try {
      const req = JSON.parse(trimmed) as JsonRpcRequest;
      const res = await handleJsonRpcMessage(storage, req);
      if (res) process.stdout.write(`${JSON.stringify(res)}\n`);
    } catch (err) {
      process.stdout.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: err instanceof Error ? err.message : 'Parse error' },
        })}\n`,
      );
    }
  })();
});
```

---

### S34 — Create `@undone/notes-mcp` tests `packages/notes-mcp/src/__tests__/notesMcp.test.ts`
- **Prerequisites:** `S31`–`S33`. Target must not exist.
- **Target:** `packages/notes-mcp/src/__tests__/notesMcp.test.ts`
- **Action:** Create.

```ts
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LocalDirStorage } from '../storage/localDirStorage.js';
import { handleJsonRpcMessage } from '../protocol/jsonRpcServer.js';
import { executeMcpTool } from '../tools/index.js';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.map((d) => rm(d, { recursive: true, force: true })));
  tempDirs.length = 0;
});

describe('@undone/notes-mcp', () => {
  it('organizes notebooks, writes markdown, composes canvas layouts, and manages kanban/tasks in LocalDirStorage', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'undone-mcp-'));
    tempDirs.push(dir);
    const storage = new LocalDirStorage(dir);

    const nb = (await executeMcpTool(storage, 'manage_notebooks', { action: 'create', title: 'Physics' })) as {
      notebook: { id: string };
    };
    const createdCanvas = (await executeMcpTool(storage, 'organize_notes', {
      action: 'create',
      notebookId: nb.notebook.id,
      title: 'Thermodynamics',
      contentType: 'canvas',
    })) as { note: { id: string } };

    const composed = (await executeMcpTool(storage, 'compose_canvas_layout', {
      noteId: createdCanvas.note.id,
      spec: {
        layout: 'flashcard_deck',
        cards: [
          { front: 'First Law', back: 'Energy conservation' },
          { front: 'Second Law', back: 'Entropy increases' },
        ],
      },
    })) as { ok: boolean; createdIds: string[] };
    expect(composed.ok).toBe(true);
    expect(composed.createdIds).toHaveLength(2);

    const mdRes = (await executeMcpTool(storage, 'write_markdown_note', {
      noteId: createdCanvas.note.id,
      title: 'Key Formulas',
      markdown: 'dU = dQ - dW',
    })) as { ok: boolean };
    expect(mdRes.ok).toBe(true);

    const searchRes = (await executeMcpTool(storage, 'search_notes', { query: 'Entropy' })) as {
      results: Array<{ id: string }>;
    };
    expect(searchRes.results.map((r) => r.id)).toContain(createdCanvas.note.id);

    const rpcInit = await handleJsonRpcMessage(storage, { jsonrpc: '2.0', id: 1, method: 'initialize' });
    expect((rpcInit?.result as { serverInfo?: { name?: string } })?.serverInfo?.name).toBe('@undone/notes-mcp');
  });
});
```

---

### S35 — Wire `@undone/notes-mcp` into monorepo `package.json`, `tsconfig.json`, `vitest.config.mts`, and `scripts/dev.mjs`
- **Prerequisites:** `S30`–`S33`.
- **Action:** Replace block (4 files).

1. `package.json` — Original block:
```json
    "build:canvas": "npm --prefix packages/canvas run build",
    "build:notes": "npm --prefix packages/notes-board run build",
    "build:notes:force": "npm --prefix packages/notes-board run build",
    "build:interaction": "npm --prefix packages/interaction-builder run build",
    "build:interaction:force": "npm --prefix packages/interaction-builder run build",
    "prebuild": "npm run build:canvas && npm run build:notes && npm run build:interaction",
```

Replacement block:
```json
    "build:canvas": "npm --prefix packages/canvas run build",
    "build:notes-mcp": "npm --prefix packages/notes-mcp run build",
    "build:notes": "npm --prefix packages/notes-board run build",
    "build:notes:force": "npm --prefix packages/notes-board run build",
    "build:interaction": "npm --prefix packages/interaction-builder run build",
    "build:interaction:force": "npm --prefix packages/interaction-builder run build",
    "prebuild": "npm run build:canvas && npm run build:notes-mcp && npm run build:notes && npm run build:interaction",
```

Original block 2 (`package.json`):
```json
    "@undone/canvas": "file:./packages/canvas",
    "@undone/notes-board": "file:./packages/notes-board",
```

Replacement block 2 (`package.json`):
```json
    "@undone/canvas": "file:./packages/canvas",
    "@undone/notes-board": "file:./packages/notes-board",
    "@undone/notes-mcp": "file:./packages/notes-mcp",
```

2. `tsconfig.json` — Original block:
```json
      "@undone/canvas/collab": ["./packages/canvas/dist/collab/index.js"],
      "@undone/notes-board": ["./packages/notes-board/dist/index.js"],
```

Replacement block (`tsconfig.json`):
```json
      "@undone/canvas/collab": ["./packages/canvas/dist/collab/index.js"],
      "@undone/notes-mcp": ["./packages/notes-mcp/dist/index.js"],
      "@undone/notes-board": ["./packages/notes-board/dist/index.js"],
```

3. `vitest.config.mts` — Original block:
```ts
      '@undone/canvas/collab': path.resolve(__dirname, './packages/canvas/src/collab/index.ts'),
      '@undone/canvas': path.resolve(__dirname, './packages/canvas/src/index.ts'),
```

Replacement block (`vitest.config.mts`):
```ts
      '@undone/canvas/collab': path.resolve(__dirname, './packages/canvas/src/collab/index.ts'),
      '@undone/canvas': path.resolve(__dirname, './packages/canvas/src/index.ts'),
      '@undone/notes-mcp': path.resolve(__dirname, './packages/notes-mcp/src/index.ts'),
```

4. `scripts/dev.mjs` — Original block:
```js
if (!fs.existsSync(path.resolve(projectRoot, "packages/canvas/dist/index.js"))) {
  console.log("[dev] Building @undone/canvas distribution...");
  execSync("npm --prefix packages/canvas run build", { cwd: projectRoot, stdio: "inherit" });
}
```

Replacement block (`scripts/dev.mjs`):
```js
if (!fs.existsSync(path.resolve(projectRoot, "packages/canvas/dist/index.js"))) {
  console.log("[dev] Building @undone/canvas distribution...");
  execSync("npm --prefix packages/canvas run build", { cwd: projectRoot, stdio: "inherit" });
}
if (!fs.existsSync(path.resolve(projectRoot, "packages/notes-mcp/dist/index.js"))) {
  console.log("[dev] Building @undone/notes-mcp distribution...");
  execSync("npm --prefix packages/notes-mcp run build", { cwd: projectRoot, stdio: "inherit" });
}
```

- **Command after edits:** Run `npm install --package-lock-only --ignore-scripts; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm run prebuild`.

---

### S36 — Create `src/modules/notes/server/mcp/mcpKeys.service.ts`
- **Prerequisites:** `S1`, `S5`. Target must not exist.
- **Target:** `src/modules/notes/server/mcp/mcpKeys.service.ts`
- **Action:** Create.

```ts
import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { getGitHubAppCredentials, getInstallationToken } from '@/src/app/api/personal-workspace/github/app/config';
import { countTry } from '@/src/server/infrastructure/rateLimit';

export class McpAuthError extends Error {
  constructor(message: string, readonly status = 403, readonly code = 'MCP_FORBIDDEN') {
    super(message);
    this.name = 'McpAuthError';
  }
}

export function hashMcpKey(rawKey: string): string {
  return createHash('sha256').update(rawKey.trim(), 'utf8').digest('hex');
}

export async function listMcpKeys(userId: string) {
  const ent = await resolveEntitlementsForUserId(userId);
  const keys = await prisma.mcpApiKey.findMany({
    where: { userId, revokedAt: null },
    orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, keyPrefix: true, scopes: true, lastUsedAt: true, createdAt: true },
  });
  return {
    allowed: ent.limits.mcpCloudAllowed,
    hostedHttpAllowed: ent.limits.mcpHostedHttpAllowed,
    maxKeys: ent.limits.mcpMaxKeys,
    effectiveTier: ent.effectiveTier,
    keys: keys.map((k) => ({
      ...k,
      lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
      createdAt: k.createdAt.toISOString(),
    })),
  };
}

export async function createMcpKey(userId: string, name: string) {
  const ent = await resolveEntitlementsForUserId(userId);
  if (!ent.limits.mcpCloudAllowed || ent.limits.mcpMaxKeys <= 0) {
    throw new McpAuthError('Upgrade to Pro, Pro+, Elite, or Elite+ to create cloud Notes MCP keys.', 403, 'UPGRADE_REQUIRED');
  }
  const activeCount = await prisma.mcpApiKey.count({ where: { userId, revokedAt: null } });
  if (activeCount >= ent.limits.mcpMaxKeys) {
    throw new McpAuthError(`Your ${ent.limits.label} plan allows up to ${ent.limits.mcpMaxKeys} active MCP keys.`, 409, 'TIER_QUOTA_EXCEEDED');
  }
  const rawSecret = `undone_mcp_${randomBytes(24).toString('base64url')}`;
  const keyPrefix = rawSecret.slice(0, 18);
  const row = await prisma.mcpApiKey.create({
    data: {
      userId,
      name: name.trim().slice(0, 60) || 'Local Agent',
      keyPrefix,
      keyHash: hashMcpKey(rawSecret),
      scopes: ['notes:read', 'notes:write'],
    },
  });
  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.keyPrefix,
    secret: rawSecret,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function revokeMcpKey(userId: string, keyId: string) {
  const res = await prisma.mcpApiKey.updateMany({
    where: { id: keyId, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (res.count === 0) throw new McpAuthError('MCP key not found.', 404, 'NOT_FOUND');
  return { ok: true };
}

export async function authenticateMcpBearer(authHeader: string | null) {
  const raw = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!raw.startsWith('undone_mcp_')) {
    throw new McpAuthError('Invalid or missing MCP Bearer key.', 401, 'UNAUTHORIZED');
  }
  const key = await prisma.mcpApiKey.findUnique({
    where: { keyHash: hashMcpKey(raw) },
    select: { id: true, userId: true, revokedAt: true },
  });
  if (!key || key.revokedAt) {
    throw new McpAuthError('MCP key has been revoked or does not exist.', 401, 'UNAUTHORIZED');
  }
  const ent = await resolveEntitlementsForUserId(key.userId);
  if (!ent.limits.mcpCloudAllowed) {
    throw new McpAuthError('Active Pro or Elite plan required for cloud Notes MCP.', 403, 'UPGRADE_REQUIRED');
  }
  await prisma.mcpApiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  return { keyId: key.id, userId: key.userId, entitlements: ent };
}

export async function issueMcpGitHubLease(authHeader: string | null) {
  const { userId, entitlements } = await authenticateMcpBearer(authHeader);
  if (!(await countTry('mcp-lease', userId, entitlements.limits.mcpLeasesPerHour, 60))) {
    throw new McpAuthError('Hourly MCP lease limit reached.', 429, 'TIER_QUOTA_EXCEEDED');
  }
  const conn = await prisma.personalWorkspaceGitHubConnection.findUnique({ where: { userId } });
  if (!conn || conn.disconnectedAt) {
    throw new McpAuthError('Connect your private GitHub repository in /notes before using cloud MCP.', 400, 'GITHUB_NOT_CONNECTED');
  }
  const creds = getGitHubAppCredentials();
  if (!creds) {
    throw new McpAuthError('GitHub App credentials are not configured on this server.', 503, 'GITHUB_UNAVAILABLE');
  }
  const minted = await getInstallationToken(conn.installationId, creds);
  if (!minted) {
    throw new McpAuthError('Could not mint GitHub installation token.', 503, 'GITHUB_UNAVAILABLE');
  }
  return {
    token: minted.token,
    repoFullName: conn.repoFullName,
    defaultBranch: conn.defaultBranch,
    workspaceId: userId,
    expiresAt: minted.expiresAt,
  };
}
```

---

### S37 — Create `/api/notes/mcp/keys/route.ts`, `/api/notes/mcp/lease/route.ts`, and `/api/notes/mcp/route.ts`
- **Prerequisites:** `S35`, `S36`. Targets must not exist.
- **Targets:**
  - `src/app/api/notes/mcp/keys/route.ts`
  - `src/app/api/notes/mcp/lease/route.ts`
  - `src/app/api/notes/mcp/route.ts`
- **Action:** Create.

`src/app/api/notes/mcp/keys/route.ts`:
```ts
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { createMcpKey, listMcpKeys, McpAuthError, revokeMcpKey } from '@/src/modules/notes/server/mcp/mcpKeys.service';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return NextResponse.json(await listMcpKeys(user.id), { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const parsed = z.object({ name: z.string().min(1).max(60) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Key name is required.' }, { status: 400 });
  try {
    return NextResponse.json(await createMcpKey(user.id, parsed.data.name), { status: 201 });
  } catch (err) {
    if (err instanceof McpAuthError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    return NextResponse.json({ error: 'Could not create MCP key.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const parsed = z.object({ keyId: z.string().min(1) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'keyId is required.' }, { status: 400 });
  try {
    return NextResponse.json(await revokeMcpKey(user.id, parsed.data.keyId));
  } catch (err) {
    if (err instanceof McpAuthError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    return NextResponse.json({ error: 'Could not revoke MCP key.' }, { status: 500 });
  }
}
```

`src/app/api/notes/mcp/lease/route.ts`:
```ts
import { NextResponse } from 'next/server';
import { issueMcpGitHubLease, McpAuthError } from '@/src/modules/notes/server/mcp/mcpKeys.service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const lease = await issueMcpGitHubLease(request.headers.get('authorization'));
    return NextResponse.json(lease, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    if (err instanceof McpAuthError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Could not issue MCP lease.' }, { status: 500 });
  }
}
```

`src/app/api/notes/mcp/route.ts`:
```ts
import { NextResponse } from 'next/server';
import { GitHubLeaseStorage, handleJsonRpcMessage, type JsonRpcRequest } from '@undone/notes-mcp';
import { countTry } from '@/src/server/infrastructure/rateLimit';
import { authenticateMcpBearer, McpAuthError } from '@/src/modules/notes/server/mcp/mcpKeys.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_MCP_BODY_BYTES = 1_048_576;

export async function POST(request: Request) {
  const len = Number(request.headers.get('content-length') ?? '0');
  if (len > MAX_MCP_BODY_BYTES) {
    return NextResponse.json({ error: 'Request too large.' }, { status: 413 });
  }

  let authCtx: Awaited<ReturnType<typeof authenticateMcpBearer>>;
  try {
    authCtx = await authenticateMcpBearer(request.headers.get('authorization'));
  } catch (err) {
    if (err instanceof McpAuthError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!authCtx.entitlements.limits.mcpHostedHttpAllowed) {
    return NextResponse.json(
      {
        error: 'Hosted Remote HTTP MCP requires Elite or Elite+. Pro users can use the local CLI with --key.',
        code: 'UPGRADE_REQUIRED',
        requiredTier: 'ELITE',
        upgradeUrl: '/settings?tab=mcp',
      },
      { status: 403 },
    );
  }

  if (!(await countTry('mcp-http-call', authCtx.userId, authCtx.entitlements.limits.mcpHostedHttpCallsPerHour, 60))) {
    return NextResponse.json({ error: 'Hourly Hosted MCP limit reached.', code: 'TIER_QUOTA_EXCEEDED' }, { status: 429 });
  }

  const rawText = await request.text();
  if (rawText.length > MAX_MCP_BODY_BYTES) {
    return NextResponse.json({ error: 'Request too large.' }, { status: 413 });
  }

  let rpcReq: JsonRpcRequest;
  try {
    rpcReq = JSON.parse(rawText) as JsonRpcRequest;
  } catch {
    return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400 });
  }

  const origin = new URL(request.url).origin;
  const authHeader = request.headers.get('authorization') ?? '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const storage = new GitHubLeaseStorage(origin, bearer);

  const response = await handleJsonRpcMessage(storage, rpcReq);
  if (!response) return new NextResponse(null, { status: 204 });
  return NextResponse.json(response, { headers: { 'Cache-Control': 'private, no-store' } });
}
```

---

### S38 — Create Phase 4 route tests `src/app/api/notes/mcp/__tests__/mcpRoutes.test.ts`
- **Prerequisites:** `S36`, `S37`. Target must not exist.
- **Target:** `src/app/api/notes/mcp/__tests__/mcpRoutes.test.ts`
- **Action:** Create.

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TIER_LIMITS } from '@/src/shared/entitlements';

const mockAuthBearer = vi.fn();
vi.mock('@/src/modules/notes/server/mcp/mcpKeys.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/src/modules/notes/server/mcp/mcpKeys.service')>();
  return {
    ...actual,
    authenticateMcpBearer: (...args: unknown[]) => mockAuthBearer(...args),
  };
});

vi.mock('@/src/server/infrastructure/rateLimit', () => ({
  countTry: vi.fn().mockResolvedValue(true),
}));

import { POST } from '../route';

describe('POST /api/notes/mcp', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects PRO users from Hosted Remote HTTP MCP with UPGRADE_REQUIRED (403)', async () => {
    mockAuthBearer.mockResolvedValueOnce({
      keyId: 'k_1',
      userId: 'u_pro',
      entitlements: { effectiveTier: 'PRO', limits: TIER_LIMITS.PRO },
    });

    const req = new Request('https://undone.one/api/notes/mcp', {
      method: 'POST',
      headers: { Authorization: 'Bearer undone_mcp_test', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe('UPGRADE_REQUIRED');
  });

  it('serves JSON-RPC tools/list for ELITE users', async () => {
    mockAuthBearer.mockResolvedValueOnce({
      keyId: 'k_2',
      userId: 'u_elite',
      entitlements: { effectiveTier: 'ELITE', limits: TIER_LIMITS.ELITE },
    });

    const req = new Request('https://undone.one/api/notes/mcp', {
      method: 'POST',
      headers: { Authorization: 'Bearer undone_mcp_test', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { result?: { tools?: Array<{ name: string }> } };
    expect(body.result?.tools?.some((t) => t.name === 'compose_canvas_layout')).toBe(true);
  });
});
```

---

## Phase 5 — Settings, Pricing, Family Plan UI, MCP Config UI & Entry Points

### S39 — Create Settings CSS & Components (`SettingsScreen.module.css`, `SettingsScreen.tsx`, `FamilyAcceptScreen.tsx`)
- **Prerequisites:** `S10`–`S17`, `S37`. Targets must not exist.
- **Targets:**
  - `src/modules/auth-user/client/settings/SettingsScreen.module.css`
  - `src/modules/auth-user/client/settings/SettingsScreen.tsx`
  - `src/modules/auth-user/client/settings/FamilyAcceptScreen.tsx`
- **Action:** Create.

`src/modules/auth-user/client/settings/SettingsScreen.module.css`:
```css
.page {
  min-height: 100%;
  padding: 28px 24px 64px;
  max-width: 1080px;
  margin: 0 auto;
  color: var(--foreground, #17171a);
}

.header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-end;
  gap: 16px;
  margin-bottom: 24px;
}

.title {
  margin: 0;
  font-size: 28px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.subtitle {
  margin: 6px 0 0;
  font-size: 14px;
  opacity: 0.72;
}

.tierPill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  background: rgba(56, 189, 248, 0.14);
  color: #0284c7;
  border: 1px solid rgba(56, 189, 248, 0.35);
}

.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.25);
  padding-bottom: 12px;
  margin-bottom: 24px;
}

.tabBtn {
  padding: 8px 16px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: transparent;
  color: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.tabBtn[aria-selected='true'] {
  background: #17171a;
  color: #f5f1ea;
}

.banner {
  padding: 12px 16px;
  border-radius: 12px;
  margin-bottom: 18px;
  font-size: 14px;
  background: rgba(56, 189, 248, 0.12);
  border: 1px solid rgba(56, 189, 248, 0.3);
}

.errorBanner {
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.35);
  color: #b91c1c;
}

.cycleToggle {
  display: inline-flex;
  gap: 4px;
  padding: 4px;
  border-radius: 10px;
  background: rgba(148, 163, 184, 0.16);
  margin-bottom: 20px;
}

.cycleBtn {
  padding: 6px 14px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.cycleBtnActive {
  background: #17171a;
  color: #f5f1ea;
}

.planGrid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 16px;
}

.card {
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 16px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 14px;
  background: rgba(255, 255, 255, 0.65);
}

.cardCurrent {
  border-color: #0284c7;
  box-shadow: 0 0 0 1px #0284c7;
}

.price {
  font-size: 26px;
  font-weight: 700;
}

.priceUnit {
  font-size: 13px;
  font-weight: 400;
  opacity: 0.7;
}

.featureList {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
}

.primaryBtn {
  padding: 10px 14px;
  border-radius: 10px;
  border: none;
  background: #17171a;
  color: #f5f1ea;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.primaryBtn:disabled {
  opacity: 0.55;
  cursor: default;
}

.secondaryBtn {
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.4);
  background: transparent;
  color: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}

.sectionCard {
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 16px;
  padding: 20px;
  margin-bottom: 18px;
  background: rgba(255, 255, 255, 0.65);
}

.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid rgba(148, 163, 184, 0.16);
}

.row:last-child {
  border-bottom: none;
}

.input {
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.45);
  font-size: 14px;
  min-width: 240px;
}

.codeBlock {
  background: #0f172a;
  color: #e2e8f0;
  padding: 14px;
  border-radius: 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  overflow-x: auto;
  white-space: pre;
}

.quotaGrid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}

.quotaItem {
  border: 1px solid rgba(148, 163, 184, 0.22);
  border-radius: 12px;
  padding: 14px;
}
```

`src/modules/auth-user/client/settings/SettingsScreen.tsx`:
```tsx
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  PLAN_CATALOG_ORDER,
  TIER_LIMITS,
  type BillingCycle,
  type EffectiveTier,
  type PaidTier,
  type TierLimits,
} from '@/src/shared/entitlements';
import styles from './SettingsScreen.module.css';

type TabId = 'billing' | 'family' | 'mcp' | 'account';

interface BillingStatusDto {
  guest: boolean;
  ownTier: EffectiveTier;
  inheritedFromFamilyTier: EffectiveTier | null;
  effectiveTier: EffectiveTier;
  limits: TierLimits;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  isFamilyOwner: boolean;
  stripeConfigured: boolean;
}

interface FamilyOverviewDto {
  hasFamily: boolean;
  isOwner: boolean;
  canManage: boolean;
  ownTier: EffectiveTier;
  effectiveTier: EffectiveTier;
  family: null | {
    id: string;
    name: string;
    maxSeats: number;
    usedSeats: number;
    owner: { id: string; name: string | null; email: string | null };
    members: Array<{ userId: string; role: string; name: string | null; email: string | null }>;
    invites: Array<{ id: string; email: string; expiresAt: string }>;
  };
}

interface McpKeysDto {
  allowed: boolean;
  hostedHttpAllowed: boolean;
  maxKeys: number;
  effectiveTier: EffectiveTier;
  keys: Array<{ id: string; name: string; keyPrefix: string; lastUsedAt: string | null; createdAt: string }>;
}

const VALID_TABS: TabId[] = ['billing', 'family', 'mcp', 'account'];

export function SettingsScreen() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') as TabId | null;
  const [tab, setTab] = useState<TabId>(initialTab && VALID_TABS.includes(initialTab) ? initialTab : 'billing');
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [billing, setBilling] = useState<BillingStatusDto | null>(null);
  const [family, setFamily] = useState<FamilyOverviewDto | null>(null);
  const [mcp, setMcp] = useState<McpKeysDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [lastInviteUrl, setLastInviteUrl] = useState<string | null>(null);
  const [familyNameDraft, setFamilyNameDraft] = useState('');
  const [mcpKeyName, setMcpKeyName] = useState('Antigravity / Claude Desktop');
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [mcpClientPreset, setMcpClientPreset] = useState<'claude' | 'antigravity' | 'offline' | 'http'>('claude');

  const loadAll = useCallback(async () => {
    setError(null);
    const bRes = await fetch('/api/billing/status');
    const bData = (await bRes.json()) as BillingStatusDto;
    setBilling(bData);

    if (!bData.guest) {
      const [fRes, mRes] = await Promise.all([fetch('/api/family'), fetch('/api/notes/mcp/keys')]);
      if (fRes.ok) {
        const fData = (await fRes.json()) as FamilyOverviewDto;
        setFamily(fData);
        if (fData.family?.name) setFamilyNameDraft(fData.family.name);
      }
      if (mRes.ok) {
        setMcp((await mRes.json()) as McpKeysDto);
      }
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const startCheckout = async (tier: PaidTier) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier, cycle }),
      });
      const data = (await res.json()) as { url?: string; mode?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Checkout failed.');
      if (data.mode === 'sandbox') {
        setNotice(`Plan updated to ${TIER_LIMITS[tier].label} (dev sandbox).`);
        await loadAll();
      } else if (data.url) {
        window.location.href = data.url;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Checkout failed.');
    } finally {
      setBusy(false);
    }
  };

  const openPortal = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/billing/portal', { method: 'POST' });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not open billing portal.');
      if (data.url) window.location.href = data.url;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Portal error.');
    } finally {
      setBusy(false);
    }
  };

  const sendFamilyInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setLastInviteUrl(null);
    try {
      const res = await fetch('/api/family/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: inviteEmail }),
      });
      const data = (await res.json()) as { inviteUrl?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Invite failed.');
      setLastInviteUrl(data.inviteUrl ?? null);
      setInviteEmail('');
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invite failed.');
    } finally {
      setBusy(false);
    }
  };

  const createNewMcpKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setCreatedSecret(null);
    try {
      const res = await fetch('/api/notes/mcp/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: mcpKeyName }),
      });
      const data = (await res.json()) as { secret?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not create MCP key.');
      setCreatedSecret(data.secret ?? null);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'MCP key error.');
    } finally {
      setBusy(false);
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.undone.one';
  const sampleKey = createdSecret ?? 'undone_mcp_YOUR_KEY_HERE';
  const configSnippet =
    mcpClientPreset === 'offline'
      ? JSON.stringify(
          {
            mcpServers: {
              'undone-notes-local': {
                command: 'npx',
                args: ['-y', '@undone/notes-mcp', '--dir', '/path/to/your/undone-notes-repo'],
              },
            },
          },
          null,
          2,
        )
      : mcpClientPreset === 'http'
        ? JSON.stringify(
            {
              mcpServers: {
                'undone-notes-http': {
                  url: `${origin}/api/notes/mcp`,
                  headers: { Authorization: `Bearer ${sampleKey}` },
                },
              },
            },
            null,
            2,
          )
        : JSON.stringify(
            {
              mcpServers: {
                'undone-notes': {
                  command: 'npx',
                  args: ['-y', '@undone/notes-mcp', '--key', sampleKey, '--url', origin],
                },
              },
            },
            null,
            2,
          );

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Account, Plans & Notes MCP</h1>
          <p className={styles.subtitle}>
            Manage your subscription, Pro+ / Elite+ Family seats, and local AI agent MCP connections.
          </p>
        </div>
        {billing && (
          <span className={styles.tierPill}>
            Current Tier: {billing.limits.label}
            {billing.inheritedFromFamilyTier ? ` (Inherited via Family)` : ''}
          </span>
        )}
      </div>

      {notice && <div className={styles.banner}>{notice}</div>}
      {error && <div className={`${styles.banner} ${styles.errorBanner}`}>{error}</div>}

      <div className={styles.tabs} role="tablist" aria-label="Settings sections">
        <button type="button" role="tab" aria-selected={tab === 'billing'} className={styles.tabBtn} onClick={() => setTab('billing')}>
          Plan & Billing
        </button>
        <button type="button" role="tab" aria-selected={tab === 'family'} className={styles.tabBtn} onClick={() => setTab('family')}>
          Family Plan
        </button>
        <button type="button" role="tab" aria-selected={tab === 'mcp'} className={styles.tabBtn} onClick={() => setTab('mcp')}>
          AI & Notes MCP
        </button>
        <button type="button" role="tab" aria-selected={tab === 'account'} className={styles.tabBtn} onClick={() => setTab('account')}>
          Quotas & Limits
        </button>
      </div>

      {tab === 'billing' && (
        <section>
          <div className={styles.cycleToggle}>
            <button
              type="button"
              className={`${styles.cycleBtn} ${cycle === 'monthly' ? styles.cycleBtnActive : ''}`}
              onClick={() => setCycle('monthly')}
            >
              Monthly
            </button>
            <button
              type="button"
              className={`${styles.cycleBtn} ${cycle === 'yearly' ? styles.cycleBtnActive : ''}`}
              onClick={() => setCycle('yearly')}
            >
              Yearly (Save ~20%)
            </button>
          </div>

          <div className={styles.planGrid}>
            {PLAN_CATALOG_ORDER.map((tierId) => {
              const info = TIER_LIMITS[tierId];
              const isCurrent = billing?.ownTier === tierId || billing?.effectiveTier === tierId;
              const price = cycle === 'yearly' ? info.yearlyPriceUsd : info.monthlyPriceUsd;
              return (
                <article key={tierId} className={`${styles.card} ${isCurrent ? styles.cardCurrent : ''}`}>
                  <div>
                    <h3>{info.label}</h3>
                    <div className={styles.price}>
                      ${price}
                      <span className={styles.priceUnit}>/{cycle === 'yearly' ? 'yr' : 'mo'}</span>
                    </div>
                    <p>{info.tagline}</p>
                    <ul className={styles.featureList}>
                      <li>{info.cohortIntakesPer30Days} cohort builds / 30d</li>
                      <li>{info.aiTurnsPerHour} AI turns / hr</li>
                      <li>{Math.round(info.maxPdfBytes / (1024 * 1024))} MiB PDF uploads</li>
                      <li>{info.mcpCloudAllowed ? `${info.mcpMaxKeys} Notes MCP keys` : 'Local --dir MCP only'}</li>
                      {info.mcpHostedHttpAllowed && <li>Hosted Remote HTTP MCP</li>}
                      {info.isFamilyPlan && <li>Up to {info.maxFamilySeats} Family seats</li>}
                    </ul>
                  </div>

                  {tierId === 'FREE' ? (
                    <button type="button" className={styles.secondaryBtn} disabled>
                      {isCurrent ? 'Current Plan' : 'Included'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={styles.primaryBtn}
                      disabled={busy || billing?.guest || billing?.ownTier === tierId}
                      onClick={() => void startCheckout(tierId)}
                    >
                      {billing?.ownTier === tierId ? 'Active Plan' : billing?.guest ? 'Sign in to Upgrade' : `Choose ${info.label}`}
                    </button>
                  )}
                </article>
              );
            })}
          </div>

          {billing && !billing.guest && billing.ownTier !== 'FREE' && (
            <div style={{ marginTop: 18 }}>
              <button type="button" className={styles.secondaryBtn} onClick={() => void openPortal()} disabled={busy}>
                Manage / Cancel Subscription
              </button>
            </div>
          )}
        </section>
      )}

      {tab === 'family' && (
        <section>
          {billing?.guest ? (
            <div className={styles.sectionCard}>Sign in with your own account to join or manage a Family Plan.</div>
          ) : !family?.hasFamily ? (
            <div className={styles.sectionCard}>
              <h3>No Family Plan Yet</h3>
              <p>Upgrade to <strong>Pro+ Family</strong> or <strong>Elite+ Family</strong> to invite up to 6 members who automatically inherit Pro or Elite benefits.</p>
              <button type="button" className={styles.primaryBtn} onClick={() => setTab('billing')}>
                View Family Plans
              </button>
            </div>
          ) : (
            <>
              <div className={styles.sectionCard}>
                <h3>
                  {family.family?.name} ({family.family?.usedSeats}/{family.family?.maxSeats} seats used)
                </h3>
                {family.canManage && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <input
                      aria-label="Family name"
                      className={styles.input}
                      value={familyNameDraft}
                      onChange={(e) => setFamilyNameDraft(e.target.value)}
                    />
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={async () => {
                        await fetch('/api/family', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ name: familyNameDraft }),
                        });
                        await loadAll();
                      }}
                    >
                      Save Name
                    </button>
                  </div>
                )}
              </div>

              {family.canManage && (
                <div className={styles.sectionCard}>
                  <h4>Invite a Family Member</h4>
                  <form onSubmit={sendFamilyInvite} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input
                      type="email"
                      required
                      placeholder="family.member@example.com"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      className={styles.input}
                    />
                    <button type="submit" className={styles.primaryBtn} disabled={busy}>
                      Create Invite Link
                    </button>
                  </form>
                  {lastInviteUrl && (
                    <div style={{ marginTop: 12 }}>
                      <p>Share this one-time invite link:</p>
                      <pre className={styles.codeBlock}>{lastInviteUrl}</pre>
                    </div>
                  )}
                </div>
              )}

              <div className={styles.sectionCard}>
                <h4>Members</h4>
                {family.family?.members.map((m) => (
                  <div key={m.userId} className={styles.row}>
                    <span>
                      <strong>{m.name || m.email || m.userId}</strong> ({m.role})
                    </span>
                    {(family.canManage && m.role !== 'OWNER') || (!family.isOwner && m.userId === billing?.limits.tier) ? null : null}
                    {m.role !== 'OWNER' && (family.canManage || m.email) && (
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={async () => {
                          await fetch(`/api/family/members/${encodeURIComponent(m.userId)}`, { method: 'DELETE' });
                          await loadAll();
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {tab === 'mcp' && (
        <section>
          <div className={styles.sectionCard}>
            <h3>Connect Your Local AI Agent (Claude, Antigravity, Cursor)</h3>
            <p>
              <code>@undone/notes-mcp</code> runs on your own machine and uses your own AI subscription—costing Undone $0 in LLM tokens.
              Free users can run open-source local-folder mode (<code>--dir</code>); Pro+ users unlock cloud GitHub-lease keys (<code>--key</code>); Elite+ users unlock Hosted Remote HTTP MCP.
            </p>

            {mcp?.allowed ? (
              <form onSubmit={createNewMcpKey} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                <input
                  aria-label="MCP key name"
                  value={mcpKeyName}
                  onChange={(e) => setMcpKeyName(e.target.value)}
                  className={styles.input}
                />
                <button type="submit" className={styles.primaryBtn} disabled={busy}>
                  Create MCP Key ({mcp.keys.length}/{mcp.maxKeys})
                </button>
              </form>
            ) : (
              <button type="button" className={styles.primaryBtn} onClick={() => setTab('billing')}>
                Upgrade to Pro for Cloud Notes MCP Keys
              </button>
            )}

            {createdSecret && (
              <div style={{ marginTop: 12 }}>
                <p><strong>Copy your MCP key now</strong> (shown once):</p>
                <pre className={styles.codeBlock}>{createdSecret}</pre>
              </div>
            )}

            {mcp && mcp.keys.length > 0 && (
              <div style={{ marginTop: 16 }}>
                {mcp.keys.map((k) => (
                  <div key={k.id} className={styles.row}>
                    <span>
                      <strong>{k.name}</strong> — <code>{k.keyPrefix}...</code>
                    </span>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={async () => {
                        await fetch('/api/notes/mcp/keys', {
                          method: 'DELETE',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ keyId: k.id }),
                        });
                        await loadAll();
                      }}
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={styles.sectionCard}>
            <h4>Client Configuration Snippet</h4>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              <button type="button" className={styles.secondaryBtn} onClick={() => setMcpClientPreset('claude')}>
                Claude Desktop / Cursor (--key)
              </button>
              <button type="button" className={styles.secondaryBtn} onClick={() => setMcpClientPreset('antigravity')}>
                Antigravity (--key)
              </button>
              <button type="button" className={styles.secondaryBtn} onClick={() => setMcpClientPreset('offline')}>
                Offline Local Folder (--dir, Free)
              </button>
              <button type="button" className={styles.secondaryBtn} onClick={() => setMcpClientPreset('http')}>
                Hosted HTTP (Elite)
              </button>
            </div>
            <pre className={styles.codeBlock}>{configSnippet}</pre>
          </div>
        </section>
      )}

      {tab === 'account' && billing && (
        <section className={styles.quotaGrid}>
          <div className={styles.quotaItem}>
            <strong>Cohort Builds (30d)</strong>
            <div>{billing.limits.cohortIntakesPer30Days}</div>
          </div>
          <div className={styles.quotaItem}>
            <strong>AI Turns / Hour</strong>
            <div>{billing.limits.aiTurnsPerHour} ({billing.limits.maxConcurrentAiRuns} concurrent)</div>
          </div>
          <div className={styles.quotaItem}>
            <strong>Max PDF Upload</strong>
            <div>{Math.round(billing.limits.maxPdfBytes / (1024 * 1024))} MiB ({billing.limits.pdfUploadsPerDay}/day)</div>
          </div>
          <div className={styles.quotaItem}>
            <strong>Shared Notes</strong>
            <div>{billing.limits.maxSharedNotes} active notes</div>
          </div>
          <div className={styles.quotaItem}>
            <strong>Study Rooms</strong>
            <div>{billing.limits.studyRoomMaxOpenStandalone} open (cap {billing.limits.studyRoomMaxCapacity})</div>
          </div>
          <div className={styles.quotaItem}>
            <strong>Notes MCP</strong>
            <div>{billing.limits.mcpHostedHttpAllowed ? 'Stdio + Hosted HTTP' : billing.limits.mcpCloudAllowed ? 'Stdio Cloud Lease' : 'Local --dir only'}</div>
          </div>
        </section>
      )}
    </main>
  );
}
```

`src/modules/auth-user/client/settings/FamilyAcceptScreen.tsx`:
```tsx
'use client';

import React, { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import styles from './SettingsScreen.module.css';

export function FamilyAcceptScreen() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token') ?? '';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/family/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not join family plan.');
      setDone(true);
      setTimeout(() => router.push('/settings?tab=family'), 800);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join family plan.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className={styles.page}>
      <div className={styles.sectionCard}>
        <h1>Join Family Plan</h1>
        <p>Accepting this invitation grants your account the shared Pro or Elite benefits of the family owner.</p>
        {error && <div className={`${styles.banner} ${styles.errorBanner}`}>{error}</div>}
        {done ? (
          <div className={styles.banner}>Joined Family Plan! Redirecting to Settings...</div>
        ) : (
          <button type="button" className={styles.primaryBtn} disabled={busy || !token} onClick={() => void accept()}>
            {busy ? 'Joining...' : 'Accept Family Invite'}
          </button>
        )}
      </div>
    </main>
  );
}
```

---

### S40 — Create Next.js App Router pages `/settings` and `/settings/family/accept`
- **Prerequisites:** `S39`. Targets must not exist.
- **Targets:**
  - `src/app/(dashboard)/settings/page.tsx`
  - `src/app/(dashboard)/settings/family/accept/page.tsx`
- **Action:** Create.

`src/app/(dashboard)/settings/page.tsx`:
```tsx
import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { SettingsScreen } from '@/src/modules/auth-user/client/settings/SettingsScreen';

export const metadata: Metadata = {
  title: 'Settings & Plans',
  robots: { index: false },
};

export default function SettingsPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24 }}>Loading settings...</div>}>
      <SettingsScreen />
    </Suspense>
  );
}
```

`src/app/(dashboard)/settings/family/accept/page.tsx`:
```tsx
import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { FamilyAcceptScreen } from '@/src/modules/auth-user/client/settings/FamilyAcceptScreen';

export const metadata: Metadata = {
  title: 'Accept Family Plan Invite',
  robots: { index: false },
};

export default function FamilyAcceptPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24 }}>Loading invitation...</div>}>
      <FamilyAcceptScreen />
    </Suspense>
  );
}
```

---

### S41 — Create reusable `UpgradePromptModal` in `src/client/components/global/UpgradePromptModal/`
- **Prerequisites:** `S3`. Targets must not exist.
- **Targets:**
  - `src/client/components/global/UpgradePromptModal/UpgradePromptModal.module.css`
  - `src/client/components/global/UpgradePromptModal/UpgradePromptModal.tsx`
- **Action:** Create.

`src/client/components/global/UpgradePromptModal/UpgradePromptModal.module.css`:
```css
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: rgba(8, 9, 12, 0.65);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.dialog {
  width: 100%;
  max-width: 420px;
  background: #17171a;
  color: #f5f1ea;
  border: 1px solid rgba(245, 241, 234, 0.12);
  border-radius: 20px;
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.primary {
  padding: 8px 16px;
  border-radius: 999px;
  background: #f5f1ea;
  color: #08090c;
  font-weight: 600;
  text-decoration: none;
}

.secondary {
  padding: 8px 14px;
  border-radius: 999px;
  border: 1px solid rgba(245, 241, 234, 0.22);
  background: transparent;
  color: #f5f1ea;
  cursor: pointer;
}
```

`src/client/components/global/UpgradePromptModal/UpgradePromptModal.tsx`:
```tsx
'use client';

import React from 'react';
import Link from 'next/link';
import styles from './UpgradePromptModal.module.css';

interface UpgradePromptModalProps {
  open: boolean;
  title?: string;
  message: string;
  onClose: () => void;
}

export function UpgradePromptModal({
  open,
  title = 'Upgrade your Undone plan',
  message,
  onClose,
}: UpgradePromptModalProps) {
  if (!open) return null;
  return (
    <div className={styles.backdrop} role="presentation" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upgrade-modal-title"
        className={styles.dialog}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="upgrade-modal-title" style={{ margin: 0, fontSize: 20 }}>
          {title}
        </h2>
        <p style={{ margin: 0, fontSize: 14, opacity: 0.85, lineHeight: 1.5 }}>{message}</p>
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={onClose}>
            Not now
          </button>
          <Link href="/settings?tab=billing" className={styles.primary} onClick={onClose}>
            See Plans
          </Link>
        </div>
      </div>
    </div>
  );
}
```

---

### S42 — Add Settings, Family & Notes MCP entry points + UI tests
- **Prerequisites:** `S39`–`S41`.
- **Action:** Replace block (4 modified files) + Create 1 test file.

1. `src/client/components/global/Sidebar/ProfilePill.tsx` — Original block 1:
```tsx
import { LogOut, UserRound, UserSearch } from 'lucide-react';
```
Replacement block 1:
```tsx
import { LogOut, Settings, UserRound, UserSearch } from 'lucide-react';
```

Original block 2 (`ProfilePill.tsx`):
```tsx
              <Link href="/u" className={styles.item} role="menuitem" onClick={() => setIsOpen(false)}><UserRound size={16} />Your profile</Link>
              <Link href="/people" className={styles.item} role="menuitem" onClick={() => setIsOpen(false)}><UserSearch size={16} />Find people</Link>
```
Replacement block 2:
```tsx
              <Link href="/u" className={styles.item} role="menuitem" onClick={() => setIsOpen(false)}><UserRound size={16} />Your profile</Link>
              <Link href="/people" className={styles.item} role="menuitem" onClick={() => setIsOpen(false)}><UserSearch size={16} />Find people</Link>
              <Link href="/settings" className={styles.item} role="menuitem" onClick={() => setIsOpen(false)}><Settings size={16} />Plans, Family &amp; MCP</Link>
```

2. `src/client/components/global/CommandPalette/CommandPalette.tsx` — Original block 1:
```tsx
      {
        id: 'go-notes',
        title: 'Open Notes',
        subtitle: 'Your saved thoughts and ideas',
        icon: <FileText size={16} />,
        category: 'action',
        action: () => navigate('/notes'),
      },
```
Replacement block 1:
```tsx
      {
        id: 'go-notes',
        title: 'Open Notes',
        subtitle: 'Your saved thoughts and ideas',
        icon: <FileText size={16} />,
        category: 'action',
        action: () => navigate('/notes'),
      },
      {
        id: 'go-settings',
        title: 'Plans, Family & Notes MCP',
        subtitle: 'Manage subscription, family seats, and MCP keys',
        icon: <FileText size={16} />,
        category: 'action',
        action: () => navigate('/settings'),
      },
```

3. `src/modules/social/client/people/ProfilePage.tsx` — Original block:
```tsx
            <span className={styles.acts}>
              <button type="button" className={button.button} onClick={() => setOpen({ kind: 'outfit' })}><Shirt aria-hidden="true" />Change outfit</button>
              <button type="button" className={button.button} data-kind="soft" onClick={() => setOpen({ kind: 'privacy' })}><Eye aria-hidden="true" />Who sees what</button>
              <button type="button" className={button.button} data-kind="soft" data-round aria-label="Share my page" onClick={() => void link()}><Share aria-hidden="true" /></button>
            </span>
```
Replacement block:
```tsx
            <span className={styles.acts}>
              <button type="button" className={button.button} onClick={() => setOpen({ kind: 'outfit' })}><Shirt aria-hidden="true" />Change outfit</button>
              <button type="button" className={button.button} data-kind="soft" onClick={() => setOpen({ kind: 'privacy' })}><Eye aria-hidden="true" />Who sees what</button>
              <button type="button" className={button.button} data-kind="soft" onClick={() => router.push('/settings')}>Plan &amp; MCP</button>
              <button type="button" className={button.button} data-kind="soft" data-round aria-label="Share my page" onClick={() => void link()}><Share aria-hidden="true" /></button>
            </span>
```

4. `src/modules/notes/client/personal-workspace/ui/connect-github-modal.tsx` — Original block:
```tsx
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isLoading}
                  data-testid="btn-close"
                  className="px-4 py-2 text-[13px] font-medium text-[#c9c5bc] bg-[#f5f1ea]/6 hover:bg-[#f5f1ea]/12 rounded-lg transition-colors cursor-pointer"
                >
                  Close
                </button>
```
Replacement block:
```tsx
                <a
                  href="/settings?tab=mcp"
                  className="px-3 py-2 text-[13px] font-medium text-[#38bdf8] hover:underline"
                >
                  Connect AI (MCP)
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isLoading}
                  data-testid="btn-close"
                  className="px-4 py-2 text-[13px] font-medium text-[#c9c5bc] bg-[#f5f1ea]/6 hover:bg-[#f5f1ea]/12 rounded-lg transition-colors cursor-pointer"
                >
                  Close
                </button>
```

5. Create `src/modules/auth-user/client/settings/__tests__/SettingsScreen.test.tsx`:
```tsx
// @vitest-environment jsdom
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { TIER_LIMITS } from '@/src/shared/entitlements';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('tab=billing'),
  useRouter: () => ({ push: vi.fn() }),
}));

import { SettingsScreen } from '../SettingsScreen';

describe('SettingsScreen', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/billing/status')) {
          return new Response(
            JSON.stringify({
              guest: false,
              ownTier: 'FREE',
              inheritedFromFamilyTier: 'PRO',
              effectiveTier: 'PRO',
              limits: TIER_LIMITS.PRO,
              subscriptionStatus: 'INACTIVE',
              currentPeriodEnd: null,
              cancelAtPeriodEnd: false,
              isFamilyOwner: false,
              stripeConfigured: false,
            }),
          );
        }
        if (url.includes('/api/family')) {
          return new Response(
            JSON.stringify({
              hasFamily: true,
              isOwner: false,
              canManage: false,
              ownTier: 'FREE',
              effectiveTier: 'PRO',
              family: { id: 'fam_1', name: 'Test Family', maxSeats: 6, usedSeats: 2, owner: { id: 'u1', name: 'Owner', email: 'o@u.dev' }, members: [], invites: [] },
            }),
          );
        }
        return new Response(
          JSON.stringify({ allowed: true, hostedHttpAllowed: false, maxKeys: 3, effectiveTier: 'PRO', keys: [] }),
        );
      }),
    );
  });

  it('renders inherited family tier badge and plan catalog cards', async () => {
    render(<SettingsScreen />);
    await waitFor(() => {
      expect(screen.getByText(/Current Tier: Pro \(Inherited via Family\)/i)).toBeTruthy();
    });
    expect(screen.getByText('Pro+ Family')).toBeTruthy();
    expect(screen.getByText('Elite+ Family')).toBeTruthy();
  });
});
```

---

### S43 — Update `MEMORY/` and `src/modules/notes/MEMORY.md`
- **Prerequisites:** `S1`–`S42`.
- **Action:** Replace block across 4 files.

1. `MEMORY/02_ARCHITECTURE.md` — Original block:
```markdown
- Workspace packages: `packages/canvas` (`@undone/canvas`, MIT local-first canvas engine: `core`, `import-excalidraw`, `react`, `blocks`, `collab`), `packages/interaction-builder` (git submodule, durable runtime/store), `packages/notes-board` (canvas/kanban UI powered by `@undone/canvas`; Excalidraw removed), `packages/mobile` (Capacitor).
```
Replacement block:
```markdown
- Workspace packages: `packages/canvas` (`@undone/canvas`, MIT), `packages/notes-mcp` (`@undone/notes-mcp`, MIT MCP server for local/cloud notes), `packages/interaction-builder` (git submodule, durable runtime/store), `packages/notes-board`, `packages/mobile` (Capacitor).
```

2. `MEMORY/05_BUILD_TEST_AND_GOTCHAS.md` — Original block:
```markdown
- Build: `npm run build` = `prisma generate` + Next build (4 GB heap). `prebuild` builds `packages/canvas`, `packages/notes-board`, and `packages/interaction-builder`.
```
Replacement block:
```markdown
- Build: `npm run build` = `prisma generate` + Next build (4 GB heap). `prebuild` builds `packages/canvas`, `packages/notes-mcp`, `packages/notes-board`, and `packages/interaction-builder`.
```

3. `MEMORY/06_STATUS_AND_CHANGELOG.md` — Original block:
```markdown
- 2026-12-28: Phase 5 complete: @undone/canvas/collab (op transport, presence, 3-way merge) + PresenceOverlay, Undone Learning OS blocks (flashcard, chunk, mini-kanban, backlink), AI synthesis Op[] compiler, and mergeCanvasV2Note.
```
Replacement block:
```markdown
- 2026-12-28: Phase 5 complete: @undone/canvas/collab (op transport, presence, 3-way merge) + PresenceOverlay, Undone Learning OS blocks (flashcard, chunk, mini-kanban, backlink), AI synthesis Op[] compiler, and mergeCanvasV2Note.
- 2026-12-28: Added @undone/notes-mcp (Local --dir, 50m GitHub lease --key, Elite Hosted HTTP), Free/Pro/Pro+/Elite/Elite+ tiers, 6-seat Family Plans, site-wide guest/tier quotas, and /settings UI.
```

4. `src/modules/notes/MEMORY.md` — Original block:
```markdown
- **Learning OS & Collab (`packages/notes-board` + `shared/personal-workspace/canvasMerge.ts`):** `undoneBlocks.tsx` + `learningBlocks.tsx` register `undone:markdown`, `undone:capture`, `undone:flashcard`, `undone:chunk`, `undone:mini-kanban`, and `undone:backlink` with `extractFlashcards`/`extractBacklinks` and `aiSynthesis.ts` (`extractSelectionContext`, `buildSynthesisOps`); `canvasMerge.ts` (`mergeCanvasV2Note`) runs 3-way per-object merge via `@undone/canvas/collab`.
```
Replacement block:
```markdown
- **Learning OS & Collab (`packages/notes-board` + `shared/personal-workspace/canvasMerge.ts`):** `undoneBlocks.tsx` + `learningBlocks.tsx` register `undone:markdown`, `undone:capture`, `undone:flashcard`, `undone:chunk`, `undone:mini-kanban`, and `undone:backlink` with `extractFlashcards`/`extractBacklinks` and `aiSynthesis.ts` (`extractSelectionContext`, `buildSynthesisOps`); `canvasMerge.ts` (`mergeCanvasV2Note`) runs 3-way per-object merge via `@undone/canvas/collab`.
- **Notes MCP (`packages/notes-mcp` + `server/mcp/mcpKeys.service.ts` + `/api/notes/mcp/*`):** 10-tool MCP server (`list_workspace_overview`, `search_notes`, `read_note`, `manage_notebooks`, `organize_notes`, `write_markdown_note`, `edit_canvas_ops`, `compose_canvas_layout`, `manage_kanban_board`, `manage_schedule_tasks`) running via LocalDir (`--dir`), 50-min GitHub lease (`--key`, Pro+), or Hosted HTTP (Elite+).
```

---

## E. Verification and failure handling

Run all checks in `D:\ThisPC\Documents\Undone\undone-site` using Windows PowerShell 5.1 (never `&&` or `||`):

| Check ID | Command | Expected outcome | Proves |
| :--- | :--- | :--- | :--- |
| `V1` | `npx prisma generate` | Exits `0`; Prisma Client regenerated with `Subscription`, `FamilyGroup`, `FamilyMember`, `FamilyInvite`, `McpApiKey`. | `R1` |
| `V2` | `npx vitest run src/server/infrastructure/entitlements/__tests__/entitlements.test.ts` | 1 file passed, 4 tests passed. | `R2`, `R3`, `R4` |
| `V3` | `npx vitest run src/modules/auth-user/server/__tests__/family-billing.test.ts` | 1 file passed, 3 tests passed. | `R4`, `R5` |
| `V4` | `npx vitest run src/server/infrastructure/entitlements/__tests__/site-guards.test.ts` | 1 file passed, 2 tests passed. | `R6`, `R7` |
| `V5` | `npm run prebuild` | Exits `0`; builds `packages/canvas`, `packages/notes-mcp`, `packages/notes-board`, and `packages/interaction-builder`. | `R8`, `R12` |
| `V6` | `npx vitest run packages/notes-mcp` | 1 file passed, 1 test passed. | `R8`, `R9`, `R10` |
| `V7` | `npx vitest run src/app/api/notes/mcp/__tests__/mcpRoutes.test.ts` | 1 file passed, 2 tests passed. | `R9`, `R11` |
| `V8` | `npx vitest run src/modules/auth-user/client/settings/__tests__/SettingsScreen.test.tsx` | 1 file passed, 1 test passed. | `R13`, `R14` |
| `V9` | `npx tsc --noEmit --incremental false` | Exits `0` with zero TypeScript errors. | All |
| `V10` | `npx vitest run packages/canvas packages/notes-mcp packages/notes-board src/modules/notes src/modules/auth-user` | All changed modules pass without regressions. | All |

### Failure recovery
- If `prisma generate` fails on `prisma/schema.prisma`, verify both edits in `S1` were applied cleanly and no duplicate `Subscription` or `FamilyGroup` model exists.
- If `@undone/notes-mcp` import fails in `tsc --noEmit`, re-run `npm run prebuild` so `packages/notes-mcp/dist/index.d.ts` exists.
- Before deploying to production Postgres, apply `prisma/sql/billing/tiers-family-and-mcp.sql` once against the target database.

---

## F. Completion report contract

When executing this handoff, report:
1. Applied step IDs (`S1`–`S43`) and any skipped or failed step.
2. Exact list of created/modified files.
3. Exact commands run (`V1`–`V10`) and their observed pass/fail outputs.
4. Any missing production environment variables (`STRIPE_*`) if deploying live billing.

**Author validation status:** All existing file anchors (`S1`, `S19`–`S29`, `S35`, `S42`, `S43`) were verified against live files on disk in `D:\ThisPC\Documents\Undone\undone-site` at commit `c0810c89155c4a9d34f8c1575ab889085a95a653`. Proposed new files and edits have **not** been executed or compiled by the author — execution and verification `V1`–`V10` remain for the executor.
