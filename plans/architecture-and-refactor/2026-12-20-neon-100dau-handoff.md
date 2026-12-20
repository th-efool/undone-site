# Hand-off: make Neon fit 100 daily users in 5 GB/month

## A. Execution contract

- **Goal:** cut Postgres egress and keep-awake traffic so about 100 daily active users fit in Neon's 5 GB/month transfer allowance and the compute can scale to zero.
- **Root:** repository root of `undone-site` (for example `D:\ThisPC\Documents\SideQuestHQ\undone-site`). All paths below are relative to it.
- **Shell:** Git Bash or PowerShell; the commands below work in both.
- **Baseline observed by the author:** branch `feat/creation-bean-redesign` at `76e1301e` (same content as master merge `e4f140a1`). The only uncommitted change is `packages/interaction-builder`, which belongs to someone else: do not touch, stage or commit it.
- **Readiness: READY.** No secrets or extra inputs are needed.

Executor sequence:
1. Run the baseline checks in each step before editing. If an "original block" does not match exactly once, stop that step, report the path and the mismatch, and carry on with the independent steps (S1–S2, S3, S4 and S5 are independent of each other).
2. Apply the steps in order, using the code exactly as given.
3. Run the checks in section E.
4. Report as described in section F.

To resume a partly applied guide, check each step's postcondition; skip the steps already satisfied and continue at the first one that isn't.

Do not deploy, push or change any Neon setting. Committing needs the user's go-ahead.

### Facts this guide relies on (verified in source)

- `/api/feed` (`src/app/api/feed/route.ts`) calls `loadAuthorizedFeedCatalog` on **every** request. That function (`src/modules/feed-home/server/feed/feedCatalog.ts`) pages through every authorised lesson 100 at a time and selects the whole `chunks` JSON (transcript text included), with no cache. This is the biggest remaining egress source: about 2–4 MB per feed load once there is real content.
- `Lesson.updatedAt` exists (`@updatedAt` in `prisma/schema.prisma`), so a cheap `aggregate` (count plus latest `updatedAt`) can tell whether the catalog has changed.
- **Production does not run the polling worker.** On Vercel, `src/server/interaction-dispatch.runtime.ts` starts the durable workflow plus a bounded `after()` drain (`maxIterations: 5`). The always-polling `src/server/interaction-worker.ts` is started only by `scripts/dev.mjs` (`npm run dev`), which every local checkout runs against whatever `DATABASE_URL` `.env` holds, Neon included. Its idle backoff already tops out at 5 s, but that still stops Neon from scaling to zero while any dev server runs.
- Client polls that keep running in hidden tabs:
  - `useMessage.ts` conversation refresh every 3.5 s, around line 237. Its 2.5 s message poll already pauses when the tab is hidden.
  - `useRoomRoster.ts` roster refresh every 15 s, or every 120 s when subscribed, around line 88.

  The study-room lease renewals (`useRoomLifecycle.ts`, `useRoomOrchestration.ts`) **must** keep running while the tab is hidden, or users get evicted, so they are deliberately left alone.
- `npm run db -- use local` (`scripts/db-profile.mjs`) switches `.env` to the local Docker copy, which `npm run db:pull` makes.

## B. Requirements and acceptance map

| ID | Behaviour | Steps | Checks |
|---|---|---|---|
| R1 | Repeated `/api/feed` calls for the same user/cohort/lesson with unchanged lessons run only a small aggregate query (no `findMany` of chunks) for up to 5 minutes | S1, S2 | V1, V2 |
| R2 | A lesson edit, publish or unpublish, or an access change (the lesson count or latest `updatedAt` changes) gives fresh data on the next request | S1, S2 | V1 |
| R3 | `npm run dev` against a Neon database does not start the polling worker unless `INTERACTION_WORKER=1`; against a local database it starts as before | S3 | V4 |
| R4 | The conversation list and roster polls make no request while the tab is hidden; returning to the tab refreshes them (the existing `focus` handlers) | S4, S5 | V3, V5 |
| R5 | Existing feed, messaging and studyroom tests and type checks still pass | all | V2, V3 |

Deferred (not in this guide): slimming the `chunks` select (the reading player needs the text), and LISTEN/NOTIFY for the dev worker.

## C. File-change manifest

| Path | Operation | Step |
|---|---|---|
| `src/modules/feed-home/server/feed/feedCatalog.ts` | modify | S1 |
| `src/modules/feed-home/server/feed/__tests__/feedCatalog.test.ts` | modify | S2 |
| `scripts/dev.mjs` | modify | S3 |
| `src/modules/messaging/client/message/hooks/useMessage.ts` | modify | S4 |
| `src/modules/studyroom/client/studyroom/hooks/useRoomRoster.ts` | modify | S5 |
| `MEMORY/04_API_CACHING_AND_PERF.md` | modify (append bullet) | S6 |
| `MEMORY/06_STATUS_AND_CHANGELOG.md` | modify (append line) | S6 |

## D. Ordered steps

### S1: Cache the feed catalog behind a cheap fingerprint

File: `src/modules/feed-home/server/feed/feedCatalog.ts`.

**Edit 1, insert after** the unique anchor `import crypto from 'crypto';`:

```ts

const CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;
const CATALOG_CACHE_MAX_ENTRIES = 200;
const catalogCache = new Map<string, { expiresAt: number; result: FeedCatalogResult }>();

/** Test hook: clears the in-process catalog cache. */
export function resetFeedCatalogCache(): void {
  catalogCache.clear();
}
```

**Edit 2, replace block.** Original (exactly once):

```ts
  const allLessons: Parameters<typeof deliveryFeedChunks>[0] = [];
  let cursor: string | undefined;
```

Replacement:

```ts
  // Cheap fingerprint (a few bytes on the wire): lesson edits, publish/unpublish and access
  // changes move the count or latest updatedAt, so the heavy chunk read reruns only then.
  const fingerprint = await prisma.lesson.aggregate({
    where: authorizedWhere,
    _count: { _all: true },
    _max: { updatedAt: true },
  });
  const cacheKey = [
    userId ?? 'anon',
    cohortId ?? '',
    lessonId ?? '',
    fingerprint._count._all,
    fingerprint._max.updatedAt?.getTime() ?? 0,
  ].join('|');
  const now = Date.now();
  const cached = catalogCache.get(cacheKey);
  if (cached && cached.expiresAt > now) return cached.result;

  const allLessons: Parameters<typeof deliveryFeedChunks>[0] = [];
  let cursor: string | undefined;
```

**Edit 3, replace block.** Original (exactly once):

```ts
  return {
    chunks,
    rejected,
    totalLessons: allLessons.length,
    vectorCacheKey,
  };
}
```

Replacement:

```ts
  const result: FeedCatalogResult = {
    chunks,
    rejected,
    totalLessons: allLessons.length,
    vectorCacheKey,
  };
  // Never cache a result that had unavailable deliveries: the route turns those into a 503
  // and they may recover on the next request.
  if (!rejected.length) {
    if (catalogCache.size >= CATALOG_CACHE_MAX_ENTRIES) {
      const oldestKey = catalogCache.keys().next().value;
      if (oldestKey !== undefined) catalogCache.delete(oldestKey);
    }
    catalogCache.set(cacheKey, { expiresAt: now + CATALOG_CACHE_TTL_MS, result });
  }
  return result;
}
```

Postcondition: the file contains `resetFeedCatalogCache` and `prisma.lesson.aggregate`. Cohort title or cover edits (which don't touch lessons) show up within at most 5 minutes, through the TTL. The cache is per server instance: a warm Vercel function reuses it, and a cold one starts empty.

Note for the executor: the cached `result` object is shared between requests. `route.ts` only reads `chunks` and `rejected`. Confirm that by running `grep -n "chunks\.\(push\|splice\|sort\)(" src/app/api/feed/route.ts src/modules/feed-home/shared/feed/feedEngine.ts`. It must print nothing for the cached array; a non-mutating `.map`/`.filter` is fine. If it prints a mutating call on the catalog array, stop and report it.

### S2: Update the catalog test for the new query and the cache

File: `src/modules/feed-home/server/feed/__tests__/feedCatalog.test.ts`.

**Edit 1, replace block.** Original:

```ts
import { loadAuthorizedFeedCatalog } from '../feedCatalog';

const f = vi.hoisted(() => ({
  lessonFindMany: vi.fn(),
}));

vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({
  prisma: {
    lesson: {
      findMany: (...args: unknown[]) => f.lessonFindMany(...args),
    },
  },
}));
```

Replacement:

```ts
import { loadAuthorizedFeedCatalog, resetFeedCatalogCache } from '../feedCatalog';

const f = vi.hoisted(() => ({
  lessonFindMany: vi.fn(),
  lessonAggregate: vi.fn(),
}));

vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({
  prisma: {
    lesson: {
      findMany: (...args: unknown[]) => f.lessonFindMany(...args),
      aggregate: (...args: unknown[]) => f.lessonAggregate(...args),
    },
  },
}));
```

**Edit 2, replace block.** Original (the first `beforeEach` in the file):

```ts
  beforeEach(() => {
    vi.clearAllMocks();
  });
```

Replacement:

```ts
  beforeEach(() => {
    vi.clearAllMocks();
    resetFeedCatalogCache();
    f.lessonAggregate.mockResolvedValue({
      _count: { _all: 1 },
      _max: { updatedAt: new Date('2026-12-01T00:00:00Z') },
    });
  });

  it('serves an unchanged catalog from cache and reloads when lessons change', async () => {
    f.lessonFindMany.mockResolvedValue([createMockLesson('c-1', 1)]);

    const first = await loadAuthorizedFeedCatalog({ userId: 'u1' });
    const second = await loadAuthorizedFeedCatalog({ userId: 'u1' });
    expect(second).toBe(first);
    expect(f.lessonFindMany).toHaveBeenCalledTimes(1);
    expect(f.lessonAggregate).toHaveBeenCalledTimes(2);

    await loadAuthorizedFeedCatalog({ userId: 'u2' });
    expect(f.lessonFindMany).toHaveBeenCalledTimes(2);

    f.lessonAggregate.mockResolvedValue({
      _count: { _all: 1 },
      _max: { updatedAt: new Date('2026-12-02T00:00:00Z') },
    });
    const third = await loadAuthorizedFeedCatalog({ userId: 'u1' });
    expect(third).not.toBe(first);
    expect(f.lessonFindMany).toHaveBeenCalledTimes(3);
  });
```

`createMockLesson` is declared after `beforeEach` inside the same `describe`. The new test calls it only at run time, so the order is fine.

Postcondition: V2 passes.

### S3: Do not start the polling worker against Neon unless asked

File: `scripts/dev.mjs`. **Replace block.** Original:

```js
const interactionWorker = spawn(process.execPath, ["--conditions=react-server", "--import", "tsx",
  "--import", "./scripts/register-root-environment.mjs", "src/server/interaction-worker.ts"], { cwd: projectRoot, stdio: "inherit" });
interactionWorker.on("error", () => console.error("[interaction-worker] Could not start. New builder jobs will remain queued."));
interactionWorker.on("exit", code => {
  if (code !== 0 && code !== null) console.error("[interaction-worker] Stopped unexpectedly. Restart npm run dev to resume builder jobs.");
});
```

Replacement:

```js
// The worker polls Postgres while idle. Against a hosted (Neon) database that keeps the compute
// awake and spends the transfer allowance, so it runs there only when asked: INTERACTION_WORKER=1.
const envFile = path.join(projectRoot, ".env");
const envText = fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8") : "";
const dbUrl = process.env.DATABASE_URL ?? parseEnv(envText).DATABASE_URL ?? "";
const hostedDb = /neon\.tech|neon\.build/i.test(dbUrl);
const startWorker = process.env.INTERACTION_WORKER === "1" || (process.env.INTERACTION_WORKER !== "0" && !hostedDb);
const interactionWorker = startWorker
  ? spawn(process.execPath, ["--conditions=react-server", "--import", "tsx",
    "--import", "./scripts/register-root-environment.mjs", "src/server/interaction-worker.ts"], { cwd: projectRoot, stdio: "inherit" })
  : null;
if (interactionWorker) {
  interactionWorker.on("error", () => console.error("[interaction-worker] Could not start. New builder jobs will remain queued."));
  interactionWorker.on("exit", code => {
    if (code !== 0 && code !== null) console.error("[interaction-worker] Stopped unexpectedly. Restart npm run dev to resume builder jobs.");
  });
} else {
  console.log("[interaction-worker] Not started: .env points at Neon. Cohort builds will wait. Use `npm run db -- use local`, or set INTERACTION_WORKER=1 to run it anyway.");
}
```

Then make the two `killProcessTree(interactionWorker);` calls null-safe. Each occurrence (about lines 110 and 120 before the edit) becomes:

```js
  if (interactionWorker) killProcessTree(interactionWorker);
```

Imports: `scripts/dev.mjs` already has `import * as fs from "node:fs";` and `import * as path from "node:path";` (lines 2–3), which the code above uses. Add exactly one line after line 4 (`import { fileURLToPath } from "node:url";`):

```js
import { parseEnv } from "node:util";
```

If `projectRoot` is not defined before the replaced block, stop and report: it is used by the original block, so it should already exist.

Postcondition: `node --check scripts/dev.mjs` exits 0.

### S4: Pause the conversation-list refresh in hidden tabs

File: `src/modules/messaging/client/message/hooks/useMessage.ts`. **Replace block.** Original:

```ts
    const interval = setInterval(() => {
      refreshConversations();
    }, 3500);
```

Replacement:

```ts
    const interval = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      refreshConversations();
    }, 3500);
```

The existing `focus` listener right below refreshes the list when the user comes back.

### S5: Pause the roster refresh in hidden tabs

File: `src/modules/studyroom/client/studyroom/hooks/useRoomRoster.ts`. **Replace block.** Original:

```ts
    const interval = setInterval(() => {
      void fetchRoster();
    }, subscribe ? 120_000 : STUDY_ROOM_LIMITS.ROSTER_POLL_INTERVAL_MS);
```

Replacement:

```ts
    const interval = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void fetchRoster();
    }, subscribe ? 120_000 : STUDY_ROOM_LIMITS.ROSTER_POLL_INTERVAL_MS);
```

Do **not** change the lease-renewal intervals in `useRoomLifecycle.ts` or `useRoomOrchestration.ts`.

### S6: Memory notes

Append this bullet to the end of `MEMORY/04_API_CACHING_AND_PERF.md`:

```md
- Neon budget (100 DAU in 5 GB/month): `loadAuthorizedFeedCatalog` caches per user/cohort/lesson for 5 min behind a `lesson.aggregate` fingerprint (count + max `updatedAt`), so repeat feed loads skip the chunk read; `scripts/dev.mjs` skips the polling interaction worker when `.env` points at Neon (`INTERACTION_WORKER=1` forces it); conversation-list and roster polls pause in hidden tabs (lease renewals deliberately keep running).
```

Append this line to the end of `MEMORY/06_STATUS_AND_CHANGELOG.md`:

```md
- 2026-12-20: Neon 100-DAU budget: feed catalog fingerprint cache, dev worker off against Neon unless INTERACTION_WORKER=1, hidden-tab pause for conversation list and roster polls (plans/architecture-and-refactor/2026-12-20-neon-100dau-handoff.md).
```

## E. Verification

| ID | Command / action | Pass condition | Proves |
|---|---|---|---|
| V1 | `npx vitest run src/modules/feed-home/server/feed/__tests__/feedCatalog.test.ts` | All tests pass, including "serves an unchanged catalog from cache…" | R1, R2 |
| V2 | `npx vitest run src/modules/feed-home src/app/api/feed` | No failures (if some fail, rerun on a clean checkout of the baseline to tell pre-existing failures apart, and report both) | R1, R5 |
| V3 | `npx vitest run src/modules/messaging src/modules/studyroom` then `npx tsc --noEmit --incremental false` | Same pass count as before the change; tsc prints no errors | R4, R5 |
| V4 | `node --check scripts/dev.mjs`, then with `.env` on a Neon profile run `npm run dev` and stop it with Ctrl+C after the first log lines (do not stop servers you didn't start) | The log shows `[interaction-worker] Not started: .env points at Neon…`; on `npm run db -- use local` (needs Docker plus a prior `npm run db:pull`) the worker starts as before | R3 |
| V5 | Manual: open `/messages` signed in, open DevTools Network, switch to another tab for 20 s, then return | No `conversations` request while hidden; one fires on return | R4 |

Expected effect, to confirm later in Neon console → Usage (an estimate from code, not measured): a feed load drops from about 2–4 MB to a few hundred bytes when nothing has changed. With dev on the local database, Neon sees only real users and can suspend between them.

Recovery: every change is local and reversible with `git checkout -- <file>` on the files in section C only. Never run that on `packages/interaction-builder`.

## F. Completion report

Report:
- the step IDs applied
- the files changed
- each V check you ran, with its actual result
- any step stopped because of an anchor mismatch (path plus what differed)
- any check you skipped, and why

Done means S1–S6 are applied and V1–V3 pass; V4 and V5 count once run, or are listed as not run.

**Author's validation:** all anchors were copied from the source at `76e1301e`, and the facts above were checked by reading the code. None of the proposed code has been run or type-checked.
