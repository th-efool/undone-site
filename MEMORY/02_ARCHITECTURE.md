# Undone — Architecture

> Owns: `src/modules/`, `src/app/`, `src/server/infrastructure/`, `src/client/components/`, `src/shared/lib`, `src/shared/api`, `packages/`, `prisma/` · Related: [05_BUILD_TEST_AND_GOTCHAS.md](05_BUILD_TEST_AND_GOTCHAS.md)

## Hot Facts
- One Next.js 16 App Router app (React 19, TS), one Vercel deploy. "Modules" are folders with enforced import rules, not separate services.
- Feature code: `src/modules/<module>/{client,server,shared}/`. Each module has `CLAUDE.md` (auto-loaded when Claude runs there) and maybe `MEMORY.md` (on demand).
- Cross-module imports: only another module's `shared/`. `eslint.config.mjs` warns on `@/src/modules/<other>/{client,server}/**`.
- Routes must stay in `src/app/` (Next.js rule) and should be thin wrappers over module code.
- Import alias: `@/` = repo root (so `@/src/modules/...`).
- Postgres via Prisma 7 (`prisma/schema.prisma`, raw SQL migrations in `prisma/sql/`), MongoDB via Mongoose (`src/server/database/mongo`, `src/server/infrastructure/db`).
- Workspace packages: `packages/canvas` (`@undone/canvas`, MIT), `packages/notes-mcp` (`@undone/notes-mcp`, MIT MCP server for notes, tasks and cohorts; bundled, `dist` and `public/mcp` are built in `prebuild`), `packages/interaction-builder` (git submodule, durable runtime/store), `packages/notes-board`, `packages/mobile` (Capacitor).

## 1. Modules
| Module | Owns | Notes |
| :--- | :--- | :--- |
| landing | marketing site | depends on cohort-builder/shared |
| cohort-builder | creation studio, curriculum, intake, source pipeline, PDF/web workers | largest module (~300 files) |
| cohort | cohort viewer, `/play`, progress, chunking/vector scoring | imports cohort-builder server (aiCache) — known boundary warning |
| feed-home | feed engine, explore, home dashboard | reads cohort + cohort-builder |
| messaging | conversations, outbox, Centrifugo, notifications, attachments | studyroom imports it for room chat |
| studyroom | rooms, presence, ambient audio | |
| social | Today on `/social`: creatures, partners, bracelets, feed, grades, ways into study rooms, cards in chats, streaks; `/people`, `/u/<name>` | `cohort` and `studyroom` routes report finished learning to it |
| notes | personal workspace, GitHub sync | uses `packages/notes-board` |
| auth-user | sign-in screens, user domain | Auth.js wiring stays in platform |

Boundary warnings still present (~45 files): run `npx eslint src/modules` to list them. Fix by moving the shared contract into the target module's `shared/` or `src/shared/`.

## 2. Platform (shared by all modules)
| Area | Path |
| :--- | :--- |
| AI clients, prompts | `src/server/infrastructure/ai` |
| Auth.js config, JWT/permission caches | `src/server/infrastructure/auth` |
| Postgres / Mongo clients | `src/server/infrastructure/db` |
| Realtime (Centrifugo dispatcher) | `src/server/infrastructure/realtime` |
| GitHub, storage, connectors, logging, workflows | `src/server/infrastructure/*` |
| Design system / global UI | `src/client/components/ui`, `src/client/components/global` |
| Global CSS + tokens | `src/app/globals.css`, `src/app/styles/` |
| Cross-cutting shared utils / API types | `src/shared/lib`, `src/shared/api` |

## 2b. Security Hardening Pointers
- Secrets & timing-safe compare: `src/server/infrastructure/auth/safeEqual.ts` (`safeSecretEqual`), `src/server/infrastructure/auth/password.ts` (`MAX_PASSWORD_LENGTH = 256`), `src/server/infrastructure/auth/liveAccount.ts` (120s TTL `seen` map).
- CSRF & JSON-LD: `validateMutationOrigin` (`src/app/api/studyroom/security.ts`) on cookie-mutating API routes; `serializeJsonLd` (`src/shared/lib/jsonLd.ts`) for JSON-LD `<script>` tags.
- Rate limits & IP: `addressOf` (`src/server/infrastructure/rateLimit.ts`), atomic SQL UPSERT in `src/modules/messaging/server/messaging/rate-limiter.service.ts`.
- Headers & anti-scraping: `next.config.ts` (`Strict-Transport-Security`, `X-Frame-Options: DENY`, `Permissions-Policy`, `frame-ancestors 'none'`, `Content-Security-Policy-Report-Only`, `productionBrowserSourceMaps: false`), `src/app/robots.ts` (AI scraper bot disallows).
- Worker & infra: `src/server/worker.ts` requires `WORKER_SECRET`, binds `127.0.0.1`, validates Zod + 2 MiB cap; `infra/centrifugo/docker-compose.yml` binds `127.0.0.1:8000` and requires secrets.

## 3. Processes
| Process | Entry | Command |
| :--- | :--- | :--- |
| Web app | `src/app` | `npm run dev` |
| General worker | `src/server/worker.ts` | `npm run worker` |
| Interaction worker | `src/server/interaction-worker.ts` | `npm run interaction:worker` |
| Messaging outbox worker | `src/server/messaging-worker.ts` | `npm run messaging:worker` |
| Centrifugo | `infra/centrifugo/` | docker compose |

## Gotchas
- **Moving a module file breaks `new URL('../..', import.meta.url)` / `path.join(__dirname, …)` strings** → codemods only fix import specifiers → grep moved files for relative string paths and recount `../`.
- **`next.config.ts` lists worker file paths** (`pdf-parser.worker.mjs`, `source-web.worker.mjs`) → update them when moving cohort-builder files.
