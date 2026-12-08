# Agent Instructions

## Stack & Architecture
- **App**: Next.js 16 (App Router) + React 19 + TypeScript (`src/app`, `src/client`, `src/server`, `src/shared`).
- **Data**: PostgreSQL via Prisma 7 (`prisma/`, `src/server/infrastructure/db/postgres`) and MongoDB via Mongoose (`src/server/infrastructure/db/mongo`).
- **Workspace Packages**: `packages/interaction-builder` (durable interactive runtime/store) and `packages/notes-board` (canvas/kanban UI).

## Modules (start here, keep context small)
Feature code lives in `src/modules/<name>/` (see `src/modules/README.md`). For a feature task, read only that module's `CLAUDE.md` and work inside it; don't explore the whole repo.
- Cross-module imports only through the other module's `shared/` layer.
- Shared platform code: `src/server/infrastructure`, `src/client/components`, `src/shared/lib`, `src/shared/api`.
- Routes stay in `src/app` and stay thin.

## Repository Memory (`MEMORY/`)
Read `MEMORY/README.md` (a short index) only for cross-cutting work, then open just the one relevant file. Update it when a cross-cutting contract or entry point changes. Terse, path-first, no secrets or logs.

## Planning & File Organization
- **Plan before structural changes**: Never create loose markdown files (`*plan*.md`, `*guide*.md`, `*assessment*.md`) in the repository root.
- Place all plans, proposals, handoff guides, and quality assessments inside `plans/` under the matching genre subfolder:
  - `plans/cohort-builder/` — Cohort creation, curriculum planning, studio stages, text pipeline, intake.
  - `plans/composer/` — Composer chat, prompt engineering, streaming turns, assistant activity.
  - `plans/feed-and-home/` — Feed engine, personal feeds, channel preferences, explore, home dashboard.
  - `plans/studyroom/` — Ambient audio engine, study rooms, Web Audio, multi-presence, messaging.
  - `plans/notes-sync/` — Local-first notes engine, GitHub sync, conflict resolution, offline storage.
  - `plans/architecture-and-refactor/` — Cross-cutting architecture proposals, performance/cost fixes, quality assessments, handoff guides.
- **Scratch intermediates**: Store temporary processing scripts or intermediate artifacts in `.tmp/` (gitignored, safe to delete/regenerate).

## Engineering & Verification Discipline
- Favor the smallest deterministic change that cleanly solves the root cause; avoid speculative abstractions and dead fallback paths.
- When workspace packages or Prisma schemas change, run `npm run prebuild` and/or `npx prisma generate` before typechecking.
- Verify changes with focused Vitest suites (`npx vitest run <paths>`) and full TypeScript verification (`npx tsc --noEmit --incremental false`).
