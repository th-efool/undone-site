# AGENTS.md — Undone

Adaptive microlearning platform. Next.js 16 App Router + React 19 + TypeScript, Postgres (Prisma 7) + MongoDB (Mongoose), one Vercel deploy.

## Work in one module (keeps context small)
- Feature code lives in `src/modules/<module>/{client,server,shared}`. For a feature task, read that module's `CLAUDE.md` and stay inside it.
- Cross-module imports go only through the other module's `shared/`. Platform code: `src/server/infrastructure`, `src/client/components`, `src/shared/lib`, `src/shared/api`.
- Routes stay in `src/app` and stay thin.

## Memory First
1. Open `MEMORY/00_INDEX_AND_RULES.md` → follow its routing table to **one** file, **one** section.
2. Update the owning memory section in the same turn as any contract/value/command change; add 1 changelog line to `MEMORY/06_STATUS_AND_CHANGELOG.md`.
3. Never create new `.md` files for a task, bug, or feature.

## Hard Rules
- Plans, proposals, handoffs and assessments go in `plans/<genre>/` (cohort-builder, composer, feed-and-home, studyroom, notes-sync, architecture-and-refactor). Never loose in repo root.
- Scratch scripts and artifacts go in `.tmp/` (gitignored).
- Smallest deterministic fix for the root cause; no speculative abstractions or dead fallbacks.
- After changing workspace packages run `npm run prebuild`; after changing the Prisma schema run `npx prisma generate`, both before typechecking.

## Test People (local databases only)
- `npm run db:seed-dev` makes them, with avatars, friendships and streaks: `maya`, `arjun`, `lena`, `tom`, `nora`, `kai`, `ines`, `sam`. Safe to rerun.
- Sign in at `/auth` → Log in: `<name>@undone.dev` / `Password123!`. "Continue as guest" is the shared guest account.
- To be several people at once, open `http://<name>.localhost:<port>`: each host keeps its own sign-in.

## Verify Before Done
- Here: tests of what you touched, `npx vitest run <module or file paths>`, and types, `npx tsc --noEmit --incremental false`.
- On the pull request GitHub runs the rest: the whole suite, lint, production build and security scan. Don't repeat those here; read only what failed: `gh run view <id> --log-failed`.
- Full recipes, known failures, pitfalls: `MEMORY/05_BUILD_TEST_AND_GOTCHAS.md`
