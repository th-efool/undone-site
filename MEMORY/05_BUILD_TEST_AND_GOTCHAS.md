# Undone — Build, Test & Gotchas

> Owns: `package.json` scripts, `scripts/`, `vercel.json`, `vitest.config.mts`, `eslint.config.mjs`, `tsconfig.json` · Related: [02_ARCHITECTURE.md](02_ARCHITECTURE.md)

## Hot Facts
- Node `>=24 <25`. Install runs `scripts/ensure-submodules.mjs` (preinstall) and `scripts/postinstall.mjs`.
- Typecheck: `npx tsc --noEmit --incremental false` (~3–5 min, clean as of 2026-12-08).
- Tests: `npx vitest run <paths>`; prefer a module path, e.g. `npx vitest run src/modules/studyroom`. The full suite takes ~4–5 min with ~3,300 tests.
- After changing workspace packages: `npm run prebuild`. After changing the Prisma schema: `npx prisma generate`.
- Build: `npm run build` = `prisma generate` + Next build (4 GB heap). `prebuild` builds `packages/canvas`, `packages/notes-mcp`, `packages/notes-board`, and `packages/interaction-builder`.
- Vercel: `scripts/postinstall.mjs` skips package builds and Prisma generate when `VERCEL=1` because `build` runs them. `npm run verify:vercel` checks deploy config.

## 1. Commands
| Task | Command |
| :--- | :--- |
| Dev server | `npm run dev` |
| Lint (incl. module boundaries) | `npx eslint src/modules/<m>` |
| Seed | `npm run db:seed-dev` (idempotent dev content: guest + 8 learners with avatars, friendships and streaks, see AGENTS.md "Test People"; 5 cohorts; all rows `dev_`-prefixed; `-- --remove` deletes them; refuses prod & requires `ALLOW_SEED_REMOTE=1` for non-local DBs), `db:purge-seed` (requires local DB + `ALLOW_DB_PURGE=1`), `db:seed-users`, `db:seed-notes` |
| Local DB copy | Docker Desktop running → `npm run db:pull [-- <profile>]` dumps the remote (DIRECT_URL) into `docker-compose.yml` postgres:17 on localhost:54329 and saves profile `local`; `npm run db -- use local` / `use neon-new` to switch |
| Messaging load | `npm run messaging:load -- --tier=65 --seconds=2` |
| Study room load | `npm run studyroom:load` |
| Worker checks | `npm run interaction:worker:check`, `npm run messaging:worker:check` |
| Android | `npm run mobile:build`, `mobile:sync`, `mobile:release:aab` |

## 2. Known failing tests
- None as of 2027-01-01 (`built-acceptance.test.ts` needs `npm run build` first). A red check on a pull request is real.
Flaky under full-suite load: `packages/interaction-builder/__tests__/benchmark.test.ts`, `src/server/infrastructure/realtime/__tests__/dispatcher.test.ts`.

## 3. What GitHub runs (`.github/`)
- `checks.yml`, on pull requests and master: types, lint, tests in 4 parts, production build, and no new package with a known high risk. `All checks` sums them up. Vercel's tick on a pull request proves nothing: it builds only master.
- Lint: `npm run lint:ci`. Old errors are counted in `eslint-suppressions.json`; only new ones fail. After fixing old ones: `npm run lint:ci -- --prune-suppressions`.
- `database.yml`: comments the SQL to run before merging, since merging deploys at once.
- `codeql.yml`: security scan, also each Monday. `dependabot.yml`: one pull request a month for small updates.
- Actions are pinned by commit; Dependabot moves the pins.

## Gotchas
- **Plan limits inside a transaction**: `resolveEntitlementsForUserId(userId, tx)`. Without `tx` it asks over a second connection, which hangs PGlite tests until they time out and can use up the pool.
- **Shell scripts on Windows**: Node `execSync` uses cmd, so `;` chaining fails. Run separate calls.
- **Raw queries with nested fragments**: write `prisma.$queryRaw(Prisma.sql`…`)`, never `Prisma.sql`/`join`/`raw`/`empty` inside `prisma.$queryRaw`…``. Turbopack can load the Prisma runtime twice; the fragment is then bound as a value (42601 near $1). Vitest does not show it.
- **Tests read SQL migrations via relative `new URL('../../…/prisma/sql/…')`**: the path depth depends on where the test file sits. Recount it after moving a test.
- **`tsconfig.json` `paths` are bundled, not only typechecked**: Turbopack follows them. Leave the extension off (`dist/canvas`): tsc takes the `.d.ts`, Turbopack the `.js`. A `.d.ts` there builds without a warning and the import is `undefined` (React #306/#130); a `.js` makes tsc read the bundle itself.
- **Heavy dirs**: `research/`, `motion-studio*/`, `generated/`, archives. Excluded via `.rgignore`, `.claudeignore`, and `.claude/settings.json` deny rules; never scan them.
