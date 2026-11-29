# Agent Instructions

## Stack & Architecture
- **App**: Next.js 16 (App Router) + React 19 + TypeScript (`src/app`, `src/client`, `src/server`, `src/shared`).
- **Data**: PostgreSQL via Prisma 7 (`prisma/`, `src/server/infrastructure/db/postgres`) and MongoDB via Mongoose (`src/server/infrastructure/db/mongo`).
- **Workspace Packages**: `packages/interaction-builder` (durable interactive runtime/store) and `packages/notes-board` (canvas/kanban UI).

## Repository Memory (`MEMORY/`)
`MEMORY/` is the repository's operational index. Before broad exploration, cross-cutting changes, or work on a documented subsystem:
1. Read `MEMORY/README.md` and the relevant `MEMORY/*.md` file first to locate authoritative contracts, routes, runtime boundaries, and focused checks.
2. Verify the exact source files being modified.
3. Update or add the relevant `MEMORY/*.md` file when a cross-cutting workflow, dependency, ownership boundary, or entry point materially changes. Keep entries terse and path-first; never store secrets, copied logs, or transient output.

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
