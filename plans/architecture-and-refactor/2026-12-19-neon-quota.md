# Neon quota exhausted early (2026-12-19)

The old Neon project (endpoint `ep-plain-dream-*`, us-east-2) answered with error 53000 (quota exceeded) early in the month on the free plan (5 GB/month network transfer, limited compute hours). It belongs to a different Neon account than the CLI is signed into (org `Hexlan` only holds the new `bold-sky-11861982`), and a quota-locked endpoint refuses connections, so its consumption could not be read directly. The figures below come from the code.

## Root cause: the dev interaction worker polls Postgres about 5 times a second, forever

`npm run dev` (scripts/dev.mjs) always starts `src/server/interaction-worker.ts` next to Next.js. With no work queued, every loop iteration did:

- `repo.claimRun(...)`: a transaction (BEGIN, claim UPDATE/SELECT, COMMIT), about 3–4 round trips
- the durable text-job tick (`text-job-runtime.ts`), which opens its own transaction (BEGIN, `SET LOCAL ...`, claim, COMMIT), about 4 round trips, or the snapshot-driver candidate SELECT on `interaction_workspaces` (a JSONB filter on `snapshot`)
- then slept `Math.min(pollIntervalMs, 200)` = **200 ms**. The 1 s default was effectively capped at 200 ms.

That works out to about 5 iterations/s × 7–8 round trips ≈ **35–40 queries/s while idle**. Each round trip costs roughly 0.4–0.6 KB on the wire (protocol messages, row descriptions, TLS framing), so:

| | per hour | per 8 h dev day | per month (22 dev days) |
|---|---|---|---|
| idle worker egress, one checkout | ~60–80 MB | ~0.5–0.65 GB | **~11–14 GB** |

That alone is 2–3 times the 5 GB allowance, and it would hit the limit after about 8–10 working days. That matches "early in the month". Every extra worktree or terminal running `npm run dev` (this repo uses several, e.g. `.tmp/wt-*`) multiplies it. A Vercel preview or production instance running the worker would too.

It also prevents **scale-to-zero**. Neon suspends compute after 5 min with no queries, and a 200 ms poll means the compute never suspends while any dev server is up. That burns compute hours at the same rate.

## Secondary contributors

1. **Feed catalog reads every lesson's full `chunks` JSON on every `/api/feed` request** (`src/modules/feed-home/server/feed/feedCatalog.ts`, pages of 100 until exhausted). Chunks may carry transcript `text` (the schema allows up to 1 MB per chunk). With 100 real lessons × ~20 chunks × ~1–2 KB, that is about 2–4 MB of egress per feed load. Fix: cache the catalog by `vectorCacheKey` / cohort `updatedAt` (in-memory or Redis), or select only the chunk fields the feed needs (move `text` out of the hot path, loading it per-chunk on demand).
2. **Messaging worker** (`npm run messaging:worker`, when run) polls the outbox every 1 s plus room lease cleanup every 30 s. Same scale-to-zero problem, smaller payloads. Fix: same backoff as below, or LISTEN/NOTIFY.
3. **Client polling while tabs are open**: builder activity (2 s when active, 20 s idle), messages (2.5 s), study-room roster (15 s), room lifecycle/orchestration intervals. Each poll is an API call that queries Postgres. Fix: pause when `document.hidden`, which some hooks already do.
4. **Worker heartbeat/supervision** writes every 15 s, and stale-message admission every 5 s. These are small, but on their own they keep compute awake. Fine once the main loop backs off, because they only run inside an iteration.

## Done in this change

- `src/server/interaction-worker.ts`: idle sleep now backs off 200 ms → 400 → 800 → … → **5 s max** and resets as soon as a run is claimed or work is done. Idle load drops from ~5 to ~0.2 iterations/s (≈ 25× less, i.e. ~0.5 GB/month per always-on dev checkout). Builder runs still drain immediately once found. The worst-case pickup delay for a fresh job while idle is 5 s.
- Local Postgres copy (`npm run db:pull`, `docker-compose.yml`, db profile `local`): day-to-day dev and tests use zero Neon quota.

## Still to do (not implemented)

1. Use the local DB by default for dev (`npm run db -- use local`) and keep Neon for previews/prod.
2. Cache or slim the feed catalog query (secondary contributor 1). This is the biggest remaining egress source once real content exists.
3. Wake the worker with Postgres `LISTEN/NOTIFY` (or the existing workflow dispatch) instead of polling, so idle = zero queries and Neon can suspend.
4. Make `scripts/dev.mjs` start the interaction worker only when `INTERACTION_WORKER=1` or when the builder is used, so plain UI work never polls.
5. Pause client polls on hidden tabs everywhere (secondary contributor 3).
6. Check Neon console → Usage on the old account to confirm the split between network transfer and compute hours.
