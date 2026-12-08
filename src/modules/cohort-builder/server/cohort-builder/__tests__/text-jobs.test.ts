import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { putTextArtifact, type TextArtifactSql } from '../text-artifacts';
import { acceptTextJob, claimTextJob, classifyTextJobError, failTextJob, heartbeatTextJob, retryTextJob, supersedeTextSourceJobs, TEXT_JOB_MAX_ATTEMPTS, textJobRetryDelayMs } from '../text-jobs';

const migration = readFileSync(new URL('../../../../../../prisma/sql/interaction/interaction-s3-storage.sql', import.meta.url), 'utf8');
const start = new Date('2026-10-13T10:00:00.000Z');
const later = (ms: number) => new Date(start.getTime() + ms);

async function setup() {
  const db = new PGlite();
  await db.exec(`CREATE TABLE "interaction_workspaces" ("id" TEXT PRIMARY KEY, "lifecycle" TEXT NOT NULL DEFAULT 'active')`);
  await db.exec(migration);
  await db.exec(`INSERT INTO "interaction_workspaces" ("id") VALUES ('workspace-a'), ('workspace-b')`);
  const sql: TextArtifactSql = { query: async (statement, parameters) => db.query<Record<string, unknown>>(statement, parameters) };
  return { db, sql };
}

describe('durable text job leases and dependencies', () => {
  it('waits for prerequisites, fences an expired worker, and accepts only owned evidence', async () => {
    const { db, sql } = await setup();
    try {
      await db.exec(`INSERT INTO "cohort_text_jobs" ("id", "workspaceId", "jobKey", "sourceId", "sourceVersion", "stage", "dependencyFingerprint", "dueAt")
        VALUES ('job-acquire', 'workspace-a', 'a', 'source-1', 0, 'acquisition', 'fingerprint-a', '2020-01-01'),
               ('job-chunk', 'workspace-a', 'b', 'source-1', 0, 'chunking', 'fingerprint-b', '2020-01-01')`);
      await db.exec(`INSERT INTO "cohort_text_job_edges" ("workspaceId", "jobId", "prerequisiteId") VALUES ('workspace-a', 'job-chunk', 'job-acquire')`);
      const first = (await claimTextJob(sql, 'worker-1', start, 2_000))!;
      expect(first.id).toBe('job-acquire');
      expect(await claimTextJob(sql, 'worker-2', start, 2_000)).toBeNull();
      expect(await heartbeatTextJob(sql, first, later(1_000), 2_000)).toBe(true);
      const acquired = await putTextArtifact(sql, { workspaceId: 'workspace-a', sourceId: 'source-1', sourceVersion: 0, kind: 'source_raw', inputFingerprint: 'fingerprint-a', bytes: Buffer.from('Source text') });
      expect(await acceptTextJob(sql, first, acquired, later(1_500))).toBe(true);
      const chunkFirst = (await claimTextJob(sql, 'worker-1', later(1_500), 2_000))!;
      expect(chunkFirst.id).toBe('job-chunk');
      const foreign = await putTextArtifact(sql, { workspaceId: 'workspace-b', kind: 'chunks', inputFingerprint: 'fingerprint-b', bytes: Buffer.from('[]') });
      expect(await acceptTextJob(sql, chunkFirst, foreign, later(1_600))).toBe(false);
      const wrongSource = await putTextArtifact(sql, { workspaceId: 'workspace-a', sourceId: 'source-2', sourceVersion: 0, kind: 'chunks', inputFingerprint: 'fingerprint-b', bytes: Buffer.from('[]') });
      expect(await acceptTextJob(sql, chunkFirst, wrongSource, later(1_600))).toBe(false);
      const wrongKind = await putTextArtifact(sql, { workspaceId: 'workspace-a', sourceId: 'source-1', sourceVersion: 0, kind: 'analysis', inputFingerprint: 'fingerprint-b', bytes: Buffer.from('[]') });
      expect(await acceptTextJob(sql, chunkFirst, wrongKind, later(1_600))).toBe(false);
      const chunkSecond = (await claimTextJob(sql, 'worker-2', later(4_000), 2_000))!;
      expect(chunkSecond.id).toBe('job-chunk');
      expect(chunkSecond.fence).toBeGreaterThan(chunkFirst.fence);
      expect(await heartbeatTextJob(sql, chunkFirst, later(4_100), 2_000)).toBe(false);
      const chunks = await putTextArtifact(sql, { workspaceId: 'workspace-a', sourceId: 'source-1', sourceVersion: 0, kind: 'chunks', inputFingerprint: 'fingerprint-b', bytes: Buffer.from('[]') });
      expect(await acceptTextJob(sql, chunkFirst, chunks, later(4_100))).toBe(false);
      await expect(acceptTextJob(sql, chunkSecond, { ...chunks, checksum: 'f'.repeat(64) }, later(4_100))).rejects.toThrow('ARTIFACT_CONTRACT_MISMATCH');
      expect(await acceptTextJob(sql, chunkSecond, chunks, later(4_100))).toBe(true);
      expect(await claimTextJob(sql, 'worker-3', later(4_200), 2_000)).toBeNull();
    } finally {
      await db.close();
    }
  }, 30_000);

  it('makes failures retryable within a ceiling and revokes old source jobs', async () => {
    const { db, sql } = await setup();
    try {
      await db.exec(`INSERT INTO "cohort_text_jobs" ("id", "workspaceId", "jobKey", "sourceId", "sourceVersion", "stage", "dependencyFingerprint", "dueAt")
        VALUES ('job-old', 'workspace-a', 'old', 'source-1', 0, 'analysis', 'old-fingerprint', '2020-01-01')`);
      const claimed = (await claimTextJob(sql, 'worker-1', start, 2_000))!;
      expect(await failTextJob(sql, claimed, 'PARTIAL_FAILURE', later(100))).toBe(true);
      expect(await retryTextJob(sql, 'workspace-b', 'job-old', later(100))).toBe(false);
      expect(await retryTextJob(sql, 'workspace-a', 'job-old', later(100))).toBe(true);
      const retry = (await claimTextJob(sql, 'worker-2', later(100), 2_000))!;
      expect(retry.fence).toBeGreaterThan(claimed.fence);
      expect(await supersedeTextSourceJobs(sql, 'workspace-a', 'source-1', 1)).toBe(1);
      expect(await failTextJob(sql, retry, 'LATE_FAILURE', later(200))).toBe(false);
      expect(await claimTextJob(sql, 'worker-3', later(3_000), 2_000)).toBeNull();
    } finally {
      await db.close();
    }
  }, 30_000);

  it('does not let an expired worker report failure before a replacement claims the job', async () => {
    const { db, sql } = await setup();
    try {
      await db.exec(`INSERT INTO "cohort_text_jobs" ("id", "workspaceId", "jobKey", "stage", "dependencyFingerprint", "dueAt")
        VALUES ('job-expired', 'workspace-a', 'expired', 'assembly', 'fingerprint', '2020-01-01')`);
      const expired = (await claimTextJob(sql, 'worker-1', start, 2_000))!;
      expect(await failTextJob(sql, expired, 'LATE_ERROR', later(2_001))).toBe(false);
      const replacement = (await claimTextJob(sql, 'worker-2', later(2_001), 2_000))!;
      expect(replacement.fence).toBeGreaterThan(expired.fence);
      expect(await failTextJob(sql, replacement, 'RETRYABLE_ERROR', later(2_100))).toBe(true);
      expect(await retryTextJob(sql, 'workspace-a', 'job-expired', later(2_200))).toBe(true);
    } finally {
      await db.close();
    }
  }, 30_000);

  it('turns three expired claims into a visible terminal failure', async () => {
    const { db, sql } = await setup();
    try {
      await db.exec(`INSERT INTO "cohort_text_jobs" ("id", "workspaceId", "jobKey", "stage", "dependencyFingerprint", "dueAt")
        VALUES ('job-crashing', 'workspace-a', 'crashing', 'assembly', 'fingerprint', '2020-01-01')`);
      for (const offset of [0, 2_001, 4_002]) {
        const claim = await claimTextJob(sql, `worker-${offset}`, later(offset), 2_000);
        expect(claim?.id).toBe('job-crashing');
      }
      const exhausted: string[][] = [];
      expect(await claimTextJob(sql, 'worker-four', later(6_003), 2_000, { onExhausted: ids => { exhausted.push(ids); } })).toBeNull();
      expect(exhausted).toEqual([['workspace-a']]);
      const row = (await db.query<{ status: string; errorCode: string; attempts: number }>(
        `SELECT "status", "errorCode", "attempts" FROM "cohort_text_jobs" WHERE "id" = 'job-crashing'`
      )).rows[0];
      expect(row).toEqual({ status: 'failed', errorCode: 'RETRY_EXHAUSTED', attempts: 3 });
      // A manual retry is a user decision and restarts the automatic attempt budget.
      expect(await retryTextJob(sql, 'workspace-a', 'job-crashing', later(6_100))).toBe(true);
      expect((await claimTextJob(sql, 'worker-five', later(6_200), 2_000))?.attempts).toBe(1);
    } finally {
      await db.close();
    }
  }, 30_000);

  it('counts each claim once: transient failures requeue with backoff, then fail visibly at the cap', async () => {
    const { db, sql } = await setup();
    try {
      await db.exec(`INSERT INTO "cohort_text_jobs" ("id", "workspaceId", "jobKey", "stage", "dependencyFingerprint", "dueAt")
        VALUES ('job-flaky', 'workspace-a', 'flaky', 'acquisition', 'fingerprint', '2020-01-01')`);
      let at = 0;
      for (let attempt = 1; attempt < TEXT_JOB_MAX_ATTEMPTS; attempt++) {
        const claim = (await claimTextJob(sql, 'worker', later(at), 2_000))!;
        expect(claim.attempts).toBe(attempt);
        expect(await failTextJob(sql, claim, 'TRANSCRIPT_RATE_LIMIT', later(at + 10))).toBe(true);
        const row = (await db.query<{ status: string; attempts: number; dueAt: string }>(
          `SELECT "status", "attempts", "dueAt" FROM "cohort_text_jobs" WHERE "id" = 'job-flaky'`)).rows[0];
        expect(row.status).toBe('queued');
        expect(row.attempts).toBe(attempt);
        // Not claimable before the backoff elapses.
        expect(await claimTextJob(sql, 'worker', later(at + 20), 2_000)).toBeNull();
        at += 10 + textJobRetryDelayMs(attempt);
      }
      const last = (await claimTextJob(sql, 'worker', later(at), 2_000))!;
      expect(last.attempts).toBe(TEXT_JOB_MAX_ATTEMPTS);
      expect(await failTextJob(sql, last, 'TRANSCRIPT_RATE_LIMIT', later(at + 10))).toBe(true);
      const final = (await db.query<{ status: string; errorCode: string; attempts: number }>(
        `SELECT "status", "errorCode", "attempts" FROM "cohort_text_jobs" WHERE "id" = 'job-flaky'`)).rows[0];
      expect(final).toEqual({ status: 'failed', errorCode: 'TRANSCRIPT_RATE_LIMIT', attempts: TEXT_JOB_MAX_ATTEMPTS });
      expect(await claimTextJob(sql, 'worker', later(at + 120_000), 2_000)).toBeNull();
    } finally {
      await db.close();
    }
  }, 30_000);

  it('supersedes stale jobs instead of failing them and never claims archived workspaces', async () => {
    const { db, sql } = await setup();
    try {
      await db.exec(`INSERT INTO "cohort_text_jobs" ("id", "workspaceId", "jobKey", "stage", "dependencyFingerprint", "dueAt")
        VALUES ('job-stale', 'workspace-a', 'stale', 'assembly', 'fingerprint', '2020-01-01'),
               ('job-archived', 'workspace-b', 'archived', 'assembly', 'fingerprint', '2020-01-01')`);
      await db.exec(`UPDATE "interaction_workspaces" SET "lifecycle" = 'archived' WHERE "id" = 'workspace-b'`);
      const claim = (await claimTextJob(sql, 'worker', start, 2_000))!;
      expect(claim.id).toBe('job-stale');
      expect(await failTextJob(sql, claim, 'STALE_ASSEMBLY_JOB', later(10))).toBe(true);
      expect((await db.query<{ status: string }>(`SELECT "status" FROM "cohort_text_jobs" WHERE "id" = 'job-stale'`)).rows[0].status).toBe('superseded');
      expect(await claimTextJob(sql, 'worker', later(20), 2_000)).toBeNull();
    } finally {
      await db.close();
    }
  }, 30_000);
});

describe('text job error classification', () => {
  it('treats provider throttling and deadlines as transient, plan drift as stale, everything else as terminal', () => {
    for (const code of ['TRANSCRIPT_RATE_LIMIT', 'TRANSCRIPT_DEADLINE', 'TRANSCRIPT_PROVIDER_FAILURE', 'PROCESSOR_DEADLINE',
      'WEB_PARSE_DEADLINE', 'RATE_LIMITED', 'AI_UNAVAILABLE', 'VIDEO_OBSERVATION_DEADLINE', 'GITHUB_DEADLINE']) {
      expect(classifyTextJobError(code)).toBe('transient');
    }
    expect(classifyTextJobError('STALE_SOURCE_JOB')).toBe('stale');
    expect(classifyTextJobError('STALE_ASSEMBLY_JOB')).toBe('stale');
    for (const code of ['PDF_UNREADABLE', 'PROCESSOR_FAILURE', 'TRANSCRIPT_UNAVAILABLE', 'STALE_SOURCE_PREREQUISITE']) {
      expect(classifyTextJobError(code)).toBe('terminal');
    }
  });

  it('backs off exponentially up to one minute', () => {
    expect([1, 2, 3, 4, 5].map(textJobRetryDelayMs)).toEqual([10_000, 20_000, 40_000, 60_000, 60_000]);
  });
});
