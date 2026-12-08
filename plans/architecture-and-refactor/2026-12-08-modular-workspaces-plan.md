# Modular workspaces plan (cut Claude cost per task)

> **Implemented 2026-12-08 (simplified):** modules are folders under `src/modules/<m>/{client,server,shared}` in the single tsconfig, not separate npm workspaces. `platform/*` was not moved; platform stays in `src/server/infrastructure`, `src/client/components`, `src/shared/lib`. Boundary lint is warn-level. Current truth lives in `MEMORY/02_ARCHITECTURE.md`; the sections below are the original proposal.

## Problem
Simple tasks burn credits because every session starts at repo root:
- `MEMORY/` is ~310 KB and AGENTS.md tells agents to read it first.
- 2,200 tracked files; `src/client/screens/dashboard` alone is 449 files.
- Features import each other freely (messaging has 56 outside importers), so agents explore widely to stay safe.

## Why not separate git repos / real microservices
This is one Next.js app deployed as one Vercel project with one Prisma schema. Splitting into separate repos means:
cross-repo version bumps for every shared type, broken App Router colocation, and duplicated deploys.
That costs more (for you and Claude) than it saves. The cost win comes from **scoping context**, not from git boundaries.

## Target: modular monorepo ("microservices-style" boundaries, one deploy)

```
undone-site/
  apps/web/                 Next.js shell: routes, layout, wiring only
  modules/
    landing/                marketing site            (src/client/screens/landing, app/(landing))
    cohort-builder/         studio + pipeline        (domain/cohort-builder, cohort-creation, screens/cohortBuilder)
    cohort/                 cohort viewer/progress   (domain/cohort, progress, screens/cohort)
    messaging/              chat, centrifugo, notifs (domain/messaging, notifications, realtime)
    studyroom/              study rooms + audio      (domain/studyroom, app/api/studyroom)
    feed-home/              feed, home dashboard     (domain/feed, home)
    notes/                  personal workspace       (client/personal-workspace, shared/personal-workspace)
    auth-user/              auth + user              (infrastructure/auth, domain/user, screens/auth)
  platform/
    contracts/              shared types/zod DTOs (the ONLY cross-module import surface)
    db/                     Prisma + Mongo clients
    ui/                     design system (client/components/ui, global)
  packages/                 existing: interaction-builder, notes-board, mobile
```

### Contracts & boundaries
1. Each module is an npm workspace (`@undone/<name>`) with `src/index.ts` (client API) and `src/server.ts` (server API). Nothing else is importable.
2. Modules may import only `platform/*` and other modules' **public entry**. Enforced by ESLint `no-restricted-imports` + a `scripts/check-boundaries.mjs` CI check.
3. Cross-module data shapes live in `platform/contracts` (zod schemas + TS types).
4. `apps/web/src/app/**` route files become thin: `export { default } from '@undone/studyroom/pages/room'`.

### Per-module Claude context (the actual cost saver)
- Each module gets a `CLAUDE.md` (< 60 lines): purpose, public API, contracts it uses, test command.
- Root `CLAUDE.md` shrinks to a module map + "open Claude in the module folder".
- `MEMORY/` is replaced by per-module `MEMORY.md` files; root keeps a short index only.
- `.claudeignore`-style exclusions via `.claude/settings.json` `permissions.deny` for `research/`, `motion-studio*`, `generated/`, `_archived_pages`, `client/archive`.
- Workflow: `cd modules/studyroom && claude` → Claude sees ~5% of the repo.

## Migration order (each step = one commit, app builds and tests pass)
1. Workspaces scaffold + `platform/contracts`, boundary lint (warn mode).
2. Low-coupling modules first: `notes`, `feed-home`, `landing`.
3. `studyroom`, `cohort`, `auth-user`.
4. `cohort-builder` (13 importers), then `messaging` (56 importers, needs contracts extraction).
5. Flip boundary lint to error; shrink root docs; regenerate memory.

## Risks
- Large import-path churn (thousands of lines); done with codemods + `tsc` per step.
- Next.js transpilation of workspace packages: `transpilePackages` in next.config.
- Vercel build root stays repo root; no deploy change.
