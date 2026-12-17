import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { cohortWorkspaceSchema, planCohortAction, type CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { initialCohort } from '@/src/modules/cohort-builder/shared/cohort-builder/intake';
import {
  computeLegacyBuildInputFingerprint,
  isBuildComplete,
  validateWorkspaceInvariants,
} from '@/src/modules/cohort-builder/shared/cohort-builder/creation-state';
import type { TextArtifactSql } from '../text-artifacts';
import type { TextJobTransactionPort } from '../text-job-scheduler';
import { reconcileTextAction } from '../text-action-jobs';
import { runDurableTextJobTick } from '../durable-text-worker';

/**
 * Path-agnostic creation scenarios. Every step runs the production commit sequence
 * (planCohortAction -> reconcileTextAction -> persist) and, for server builds, the real durable
 * worker. After every commit and every worker tick the harness asserts:
 *   - cross-region invariants (validateWorkspaceInvariants)
 *   - liveness: a queued/processing build always has a queued or running job to make progress.
 * A new source kind, stage or action only needs a scenario here; the checks stay the same.
 */

const sqlFile = (name: string) => readFileSync(new URL(`../../../../../../prisma/sql/interaction/${name}`, import.meta.url), 'utf8');
const WORKSPACE_ID = '11111111-1111-4111-8111-111111111111';
const RAFT = 'Raft achieves consensus via leader election and log replication. Quorums overlap on every committed entry.';
const PAXOS = 'Paxos reaches agreement with proposers, acceptors and learners. A majority quorum accepts each ballot.';
// Claims compare dueAt with a JS timestamp; one day ahead is past every dueAt whatever the DB session time zone.
const workerNow = () => new Date(Date.now() + 86_400_000);

type Action = Record<string, unknown> & { type: string };

async function createHarness(initial: CohortWorkspace = startWorkspace()) {
  const db = new PGlite();
  await db.exec(`
    CREATE TABLE "interaction_workspaces" ("id" TEXT PRIMARY KEY, "snapshot" JSONB NOT NULL, "lifecycle" TEXT NOT NULL DEFAULT 'active',
      "domainId" TEXT DEFAULT 'cohort', "revision" INTEGER NOT NULL DEFAULT 0, "sequence" INTEGER NOT NULL DEFAULT 0,
      "contextEpoch" INTEGER NOT NULL DEFAULT 0, "updatedAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE "interaction_events" ("id" TEXT PRIMARY KEY, "workspaceId" TEXT NOT NULL, "sequence" INTEGER NOT NULL,
      "protocolVersion" INTEGER NOT NULL DEFAULT 1, "type" TEXT NOT NULL, "revision" INTEGER, "payload" JSONB NOT NULL,
      "createdAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP);`);
  await db.exec(sqlFile('interaction-s3-storage.sql'));
  await db.exec(sqlFile('interaction-journey-stages.sql'));
  await db.query(`INSERT INTO "interaction_workspaces" ("id", "snapshot") VALUES ($1, $2::jsonb)`, [WORKSPACE_ID, JSON.stringify(initial)]);

  const sql: TextArtifactSql = { query: async (statement, parameters) => db.query<Record<string, unknown>>(statement, parameters) };
  const transaction: TextJobTransactionPort = {
    transaction: work => db.transaction(tx => work({ query: async (statement, parameters) => tx.query<Record<string, unknown>>(statement, parameters) })),
  };
  let actionCount = 0;

  async function load() {
    const row = (await db.query<{ snapshot: unknown; revision: number }>(
      `SELECT "snapshot", "revision" FROM "interaction_workspaces" WHERE "id" = $1`, [WORKSPACE_ID])).rows[0];
    return { state: cohortWorkspaceSchema.parse(row.snapshot), revision: Number(row.revision) };
  }

  async function check(label: string) {
    const { state } = await load();
    const report = validateWorkspaceInvariants(state);
    expect(report.violations, `${label}: invariants`).toEqual([]);
    if (state.processing.driver === 'durable' && ['queued', 'processing'].includes(state.processing.status)) {
      const live = await db.query(`SELECT 1 FROM "cohort_text_jobs" WHERE "workspaceId" = $1 AND "status" IN ('queued', 'running')`, [WORKSPACE_ID]);
      expect(live.rows.length, `${label}: a ${state.processing.status} build has no live job`).toBeGreaterThan(0);
    }
    return state;
  }

  /** Production commit sequence; domain errors are returned so randomized runs can skip invalid actions. */
  async function commit(action: Action): Promise<{ state: CohortWorkspace } | { error: string }> {
    const { state, revision } = await load();
    let next: CohortWorkspace;
    try {
      const plan = planCohortAction(state, action, {
        actionId: `action-${++actionCount}`, workspaceId: WORKSPACE_ID,
        expectedRevision: revision, currentRevision: revision, entityVersions: new Map(),
      });
      next = cohortWorkspaceSchema.parse(await transaction.transaction(tx => reconcileTextAction(tx, WORKSPACE_ID, plan.nextState, action)));
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
    await db.query(`UPDATE "interaction_workspaces" SET "snapshot" = $1::jsonb, "revision" = "revision" + 1 WHERE "id" = $2`,
      [JSON.stringify(next), WORKSPACE_ID]);
    return { state: await check(`after ${action.type}`) };
  }

  async function act(action: Action): Promise<CohortWorkspace> {
    const result = await commit(action);
    if ('error' in result) throw new Error(`${action.type} failed: ${result.error}`);
    return result.state;
  }

  /** Runs the real durable worker until it has nothing left to claim. */
  async function drain(): Promise<CohortWorkspace> {
    for (let tick = 0; tick < 60; tick++) {
      const result = await runDurableTextJobTick({
        sql, transaction, workerId: 'scenario-worker', leaseMs: 60_000, now: workerNow,
        loadWorkspace: async () => (await load()).state,
      });
      await check(`worker tick ${tick} (${result.status})`);
      if (result.status === 'idle') return (await load()).state;
    }
    throw new Error('durable worker did not become idle');
  }

  return { act, commit, drain, load, close: () => db.close() };
}

function startWorkspace(): CohortWorkspace {
  const workspace = initialCohort('Distributed consensus');
  workspace.journey = { version: 1, step: 'material_input', branch: 'have_material', processingStarted: false, intentVersion: 0 };
  return workspace;
}

const extracted = (label: string, text: string): Action =>
  ({ type: 'add_text_source', label, text, extraction: { text, locations: [{ start: 0, end: text.length }] } });
const serverText = (label: string, text: string): Action => ({ type: 'add_text_source', label, text });

function expectReady(state: CohortWorkspace) {
  expect(state.journey?.step).toBe('ready');
  expect(state.processing.status).toBe('ready');
  expect(isBuildComplete(state)).toBe(true);
}

describe('cohort creation scenarios (every path, every step settled)', () => {
  it('browser-built cohort is ready with no job rows', async () => {
    const h = await createHarness();
    try {
      await h.act(extracted('Raft', RAFT));
      expectReady(await h.act({ type: 'begin_material_processing' }));
    } finally { await h.close(); }
  });

  it('server-built cohort is ready after the durable worker drains', async () => {
    const h = await createHarness();
    try {
      await h.act(serverText('Raft', RAFT));
      const queued = await h.act({ type: 'begin_material_processing' });
      expect(queued.journey?.step).toBe('processing');
      expectReady(await h.drain());
    } finally { await h.close(); }
  });

  for (const path of ['browser', 'server'] as const) {
    const build = async (h: Awaited<ReturnType<typeof createHarness>>) => {
      await h.act(path === 'browser' ? extracted('Raft', RAFT) : serverText('Raft', RAFT));
      await h.act({ type: 'begin_material_processing' });
      return path === 'server' ? h.drain() : (await h.load()).state;
    };

    it(`${path}: curating lessons at ready keeps the build ready`, async () => {
      const h = await createHarness();
      try {
        const ready = await build(h);
        const lessonId = ready.lessons[0].id;
        expectReady(await h.act({ type: 'edit_lesson', lessonId, title: 'Edited at ready' }));
        expectReady(await h.act({ type: 'set_lesson_pin', lessonId, pinned: true }));
        expectReady(await h.act({ type: 'add_lesson', title: 'Extra lesson', objective: 'Extra objective' }));
      } finally { await h.close(); }
    });

    it(`${path}: curating lessons in review keeps the build complete and releasable`, async () => {
      const h = await createHarness();
      try {
        const ready = await build(h);
        await h.act({ type: 'open_review' });
        const edited = await h.act({ type: 'edit_lesson', lessonId: ready.lessons[0].id, title: 'Edited in review' });
        expect(edited.journey?.step).toBe('review');
        expect(isBuildComplete(edited)).toBe(true);
        const prepared = await h.act({ type: 'prepare_release', mode: 'private_activation' });
        expect(prepared.release?.status).toBe('prepared');
      } finally { await h.close(); }
    });

    it(`${path}: a preference change rebuilds on the server and returns to ready`, async () => {
      const h = await createHarness();
      try {
        await build(h);
        const queued = await h.act({ type: 'set_audience', audience: 'Staff engineers' });
        expect(queued.journey?.step).toBe('processing');
        expectReady(await h.drain());
      } finally { await h.close(); }
    });

    it(`${path}: adding a source to a ready cohort settles and completes`, async () => {
      const h = await createHarness();
      try {
        await build(h);
        await h.act(path === 'browser' ? extracted('Paxos', PAXOS) : serverText('Paxos', PAXOS));
        expectReady(await h.drain());
      } finally { await h.close(); }
    });

    it(`${path}: removing the only source returns to material input`, async () => {
      const h = await createHarness();
      try {
        const ready = await build(h);
        const emptied = await h.act({ type: 'remove_source', sourceId: ready.sources[0].id });
        expect(emptied.journey?.step).toBe('material_input');
        expect(emptied.processing.status).toBe('idle');
      } finally { await h.close(); }
    });
  }

  it('canceling a server build and retrying completes', async () => {
    const h = await createHarness();
    try {
      await h.act(serverText('Raft', RAFT));
      await h.act({ type: 'begin_material_processing' });
      const canceled = await h.act({ type: 'cancel_text_processing' });
      expect(canceled.processing.status).toBe('idle');
      await h.act({ type: 'retry_processing' });
      expectReady(await h.drain());
    } finally { await h.close(); }
  });

  it('a pre-v2 build record is upgraded before curation can invalidate it', async () => {
    const h = await createHarness();
    try {
      await h.act(extracted('Raft', RAFT));
      const ready = await h.act({ type: 'begin_material_processing' });
      const legacy = structuredClone(ready);
      legacy.processing.buildInputFingerprint = computeLegacyBuildInputFingerprint(legacy);
      const restarted = await createHarness(legacy);
      try {
        expectReady(await restarted.act({ type: 'edit_lesson', lessonId: legacy.lessons[0].id, title: 'Edited legacy' }));
      } finally { await restarted.close(); }
    } finally { await h.close(); }
  });

  it('randomized action sequences never break an invariant or strand a build', async () => {
    // Small deterministic PRNG (mulberry32) so failures replay exactly from the printed seed.
    const prng = (seed: number) => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
    };
    const pool: Array<(state: CohortWorkspace, random: () => number) => Action | null> = [
      () => extracted(`Note ${Math.random().toString(36).slice(2, 6)}`, PAXOS),
      () => serverText(`Server ${Math.random().toString(36).slice(2, 6)}`, RAFT),
      () => ({ type: 'begin_material_processing' }),
      () => ({ type: 'open_review' }),
      () => ({ type: 'open_materials' }),
      () => ({ type: 'retry_processing' }),
      () => ({ type: 'cancel_text_processing' }),
      (_, random) => ({ type: 'set_audience', audience: random() < 0.5 ? 'Beginners' : 'Experts' }),
      (_, random) => ({ type: 'set_daily_minutes', dailyMinutes: random() < 0.5 ? 30 : 45 }),
      () => ({ type: 'add_lesson', title: 'Learner lesson', objective: 'Learner objective' }),
      state => state.lessons[0] ? { type: 'edit_lesson', lessonId: state.lessons[0].id, title: 'Edited' } : null,
      state => state.lessons[0] ? { type: 'set_lesson_pin', lessonId: state.lessons[0].id, pinned: !state.lessons[0].pinned } : null,
      state => state.sources[0] ? { type: 'remove_source', sourceId: state.sources[0].id } : null,
      () => ({ type: 'prepare_release', mode: 'private_activation' }),
    ];
    for (let seed = 1; seed <= 12; seed++) {
      const random = prng(seed);
      const h = await createHarness();
      try {
        for (let step = 0; step < 14; step++) {
          if (random() < 0.25) { await h.drain(); continue; }
          const { state } = await h.load();
          const action = pool[Math.floor(random() * pool.length)](state, random);
          if (action) await h.commit(action);
        }
        const settled = await h.drain();
        if (settled.sources.length && settled.journey?.processingStarted && settled.processing.status === 'queued') {
          throw new Error(`seed ${seed}: build still queued after the worker went idle`);
        }
      } catch (error) {
        throw new Error(`seed ${seed}: ${error instanceof Error ? error.message : String(error)}`);
      } finally { await h.close(); }
    }
  }, 240_000);
});
