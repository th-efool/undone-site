import { randomUUID } from 'node:crypto';
import { readTextArtifact, type CohortTextArtifactKind, type TextArtifactSql } from './text-artifacts';

const stageArtifactKind: Record<string, CohortTextArtifactKind> = {
  acquisition: 'source_raw', extraction: 'extraction', understanding: 'understanding', chunking: 'chunks',
  analysis: 'analysis', assembly: 'assembly', recommendations: 'recommendations', discovery: 'discovery',
};

export interface ClaimedTextJob {
  id: string;
  workspaceId: string;
  stage: string;
  sourceId: string | null;
  sourceVersion: number | null;
  dependencyFingerprint: string;
  fence: number;
  leaseToken: string;
  leaseUntil: Date;
  attempts?: number;
}

const leaseBounds = (now: Date, leaseMs: number) => {
  if (!Number.isFinite(now.getTime()) || !Number.isSafeInteger(leaseMs) || leaseMs < 1_000 || leaseMs > 300_000) throw new Error('INVALID_JOB_LEASE');
  return { at: now.toISOString(), until: new Date(now.getTime() + leaseMs).toISOString() };
};

/**
 * Single attempt ceiling for automatic work. Each claim counts exactly one attempt (crash,
 * transient failure, or success); nothing else increments. Manual retries reset the counter.
 */
export const TEXT_JOB_MAX_ATTEMPTS = 3;

const transientCodes = new Set([
  'RATE_LIMITED', 'AI_UNAVAILABLE', 'VIDEO_OBSERVATION_DEADLINE',
  'TRANSCRIPT_RATE_LIMIT', 'TRANSCRIPT_DEADLINE', 'TRANSCRIPT_PROVIDER_FAILURE',
  'PROCESSOR_DEADLINE', 'WEB_PARSE_DEADLINE',
  // Concurrent canonical commit; the next attempt re-reads the workspace.
  'STALE_WORKSPACE', 'TEXT_PROJECTION_CONFLICT',
]);
/**
 * The job no longer matches the current plan (the canonical enqueue would supersede it anyway).
 * STALE_SOURCE_PREREQUISITE stays terminal: the job is still planned, so superseding could loop.
 */
const staleCodes = new Set(['STALE_SOURCE_JOB', 'STALE_ASSEMBLY_JOB']);

export type TextJobErrorClass = 'transient' | 'stale' | 'terminal';

export function classifyTextJobError(code: string): TextJobErrorClass {
  if (staleCodes.has(code)) return 'stale';
  if (transientCodes.has(code) || /_(DEADLINE|RATE_LIMIT|RATE_LIMITED)$/.test(code)) return 'transient';
  return 'terminal';
}

/** Backoff after the given (1-based) attempt: 10s, 20s, 40s, capped at 60s. */
export function textJobRetryDelayMs(attempts: number): number {
  const exponent = Math.max(0, Math.min(10, Math.floor(attempts) - 1));
  return Math.min(60_000, 10_000 * 2 ** exponent);
}

/** Expired leases that already used every attempt become visible terminal failures. Returns affected workspaces. */
export async function sweepExhaustedTextJobs(sql: TextArtifactSql, now: Date): Promise<string[]> {
  if (!Number.isFinite(now.getTime())) throw new Error('INVALID_SWEEP_TIME');
  const swept = await sql.query(`UPDATE "cohort_text_jobs"
    SET "status" = 'failed', "errorCode" = 'RETRY_EXHAUSTED', "fence" = "fence" + 1,
        "leaseOwner" = NULL, "leaseToken" = NULL, "leaseUntil" = NULL, "updatedAt" = $1::timestamp
    WHERE "status" = 'running' AND "leaseUntil" < $1::timestamp AND "attempts" >= $2
    RETURNING "workspaceId"`, [now.toISOString(), TEXT_JOB_MAX_ATTEMPTS]);
  return [...new Set((swept.rows ?? []).map(row => String(row.workspaceId)))];
}

/** One SQL statement claims a ready node; dependency edges remain authoritative. Archived workspaces are never claimed. */
export async function claimTextJob(sql: TextArtifactSql, workerId: string, now: Date, leaseMs: number, options?: {
  /** Called with workspaces whose expired jobs were just exhausted, so callers can project status. */
  onExhausted?: (workspaceIds: string[]) => Promise<void> | void;
}): Promise<ClaimedTextJob | null> {
  if (!workerId.trim()) throw new Error('INVALID_WORKER_ID');
  const time = leaseBounds(now, leaseMs);
  const token = randomUUID();
  const exhausted = await sweepExhaustedTextJobs(sql, now);
  if (exhausted.length && options?.onExhausted) await options.onExhausted(exhausted);
  const result = await sql.query(`WITH candidate AS (
    SELECT j."id" FROM "cohort_text_jobs" j
    JOIN "interaction_workspaces" w ON w."id" = j."workspaceId" AND w."lifecycle" = 'active'
    WHERE j."handlerVersion" IN (1,2,3) AND j."attempts" < $5 AND ((j."status" = 'queued' AND j."dueAt" <= $1::timestamp)
      OR (j."status" = 'running' AND j."leaseUntil" < $1::timestamp))
      AND NOT EXISTS (
        SELECT 1 FROM "cohort_text_job_edges" e
        JOIN "cohort_text_jobs" prerequisite ON prerequisite."id" = e."prerequisiteId" AND prerequisite."workspaceId" = e."workspaceId"
        WHERE e."jobId" = j."id" AND e."workspaceId" = j."workspaceId" AND prerequisite."status" <> 'accepted'
      )
    ORDER BY j."dueAt", j."createdAt"
    FOR UPDATE OF j SKIP LOCKED LIMIT 1
  )
  UPDATE "cohort_text_jobs" j
  SET "status" = 'running', "leaseOwner" = $2, "leaseToken" = $3,
      "leaseUntil" = $4::timestamp, "fence" = j."fence" + 1,
      "attempts" = j."attempts" + 1, "updatedAt" = $1::timestamp
  FROM candidate WHERE j."id" = candidate."id"
  RETURNING j."id", j."workspaceId", j."stage", j."sourceId", j."sourceVersion",
    j."dependencyFingerprint", j."fence", j."leaseToken", j."leaseUntil", j."attempts"`,
  [time.at, workerId, token, time.until, TEXT_JOB_MAX_ATTEMPTS]);
  const row = result.rows[0];
  return row ? {
    id: String(row.id), workspaceId: String(row.workspaceId), stage: String(row.stage),
    sourceId: row.sourceId === null ? null : String(row.sourceId),
    sourceVersion: row.sourceVersion === null ? null : Number(row.sourceVersion),
    dependencyFingerprint: String(row.dependencyFingerprint), fence: Number(row.fence),
    leaseToken: String(row.leaseToken), leaseUntil: new Date(String(row.leaseUntil)),
    ...(row.attempts !== undefined ? { attempts: Number(row.attempts) } : {}),
  } : null;
}

export async function heartbeatTextJob(sql: TextArtifactSql, job: ClaimedTextJob, now: Date, leaseMs: number): Promise<boolean> {
  const time = leaseBounds(now, leaseMs);
  const result = await sql.query(`UPDATE "cohort_text_jobs"
    SET "leaseUntil" = $1::timestamp, "updatedAt" = $2::timestamp
    WHERE "id" = $3 AND "workspaceId" = $4 AND "status" = 'running'
      AND "leaseToken" = $5 AND "fence" = $6 AND "leaseUntil" > $2::timestamp
    RETURNING "id"`, [time.until, time.at, job.id, job.workspaceId, job.leaseToken, job.fence]);
  return result.rows.length === 1;
}

/** Verify retained bytes, then atomically recheck ownership, lease, and dependencies in SQL. */
export async function acceptTextJob(sql: TextArtifactSql, job: ClaimedTextJob, artifact: {
  id: string; workspaceId: string; kind: string; inputFingerprint: string; checksum: string;
}, now: Date): Promise<boolean> {
  if (artifact.workspaceId !== job.workspaceId || artifact.inputFingerprint !== job.dependencyFingerprint || artifact.kind !== stageArtifactKind[job.stage]) return false;
  await readTextArtifact(sql, job.workspaceId, artifact.id, {
    kind: artifact.kind as CohortTextArtifactKind, inputFingerprint: artifact.inputFingerprint, checksum: artifact.checksum,
  });
  const result = await sql.query(`UPDATE "cohort_text_jobs" j
    SET "status" = 'accepted', "resultArtifactId" = $1,
        "leaseOwner" = NULL, "leaseToken" = NULL, "leaseUntil" = NULL, "updatedAt" = $2::timestamp
    WHERE j."id" = $3 AND j."workspaceId" = $4 AND j."status" = 'running'
      AND j."leaseToken" = $5 AND j."fence" = $6 AND j."leaseUntil" > $2::timestamp
      AND j."dependencyFingerprint" = $7
      AND EXISTS (SELECT 1 FROM "cohort_text_artifacts" a
        WHERE a."id" = $1 AND a."workspaceId" = j."workspaceId"
          AND a."kind" = $8 AND a."inputFingerprint" = $7 AND a."checksum" = $9
          AND a."sourceId" IS NOT DISTINCT FROM j."sourceId"
          AND a."sourceVersion" IS NOT DISTINCT FROM j."sourceVersion"
          AND a."byteLength" = octet_length(a."body"))
      AND NOT EXISTS (SELECT 1 FROM "cohort_text_job_edges" e
        JOIN "cohort_text_jobs" prerequisite ON prerequisite."id" = e."prerequisiteId" AND prerequisite."workspaceId" = e."workspaceId"
        WHERE e."jobId" = j."id" AND e."workspaceId" = j."workspaceId" AND prerequisite."status" <> 'accepted')
    RETURNING j."id"`,
  [artifact.id, now.toISOString(), job.id, job.workspaceId, job.leaseToken, job.fence,
    job.dependencyFingerprint, artifact.kind, artifact.checksum]);
  return result.rows.length === 1;
}

/**
 * Owned-lease failure. Transient errors requeue with backoff while attempts remain (the claim
 * already counted this attempt, so nothing increments here); stale errors supersede the job;
 * anything else, and a transient error on the last attempt, becomes a visible failure that keeps
 * the original error code.
 */
export async function failTextJob(sql: TextArtifactSql, job: ClaimedTextJob, errorCode: string, now: Date): Promise<boolean> {
  if (!Number.isFinite(now.getTime())) throw new Error('INVALID_FAILURE_TIME');
  const code = errorCode.slice(0, 100);
  const kind = classifyTextJobError(code);
  const attempts = job.attempts ?? TEXT_JOB_MAX_ATTEMPTS;
  const owned = `"id" = $2 AND "workspaceId" = $3 AND "status" = 'running'
      AND "leaseToken" = $4 AND "fence" = $5 AND "leaseUntil" > $6::timestamp`;
  const params = [code, job.id, job.workspaceId, job.leaseToken, job.fence, now.toISOString()];
  if (kind === 'transient' && attempts < TEXT_JOB_MAX_ATTEMPTS) {
    const dueAt = new Date(now.getTime() + textJobRetryDelayMs(attempts));
    const result = await sql.query(`UPDATE "cohort_text_jobs"
      SET "status" = 'queued', "dueAt" = $7::timestamp, "errorCode" = $1,
          "leaseOwner" = NULL, "leaseToken" = NULL, "leaseUntil" = NULL, "updatedAt" = $6::timestamp
      WHERE ${owned} RETURNING "id"`, [...params, dueAt.toISOString()]);
    return result.rows.length === 1;
  }
  const status = kind === 'stale' ? 'superseded' : 'failed';
  const result = await sql.query(`UPDATE "cohort_text_jobs"
    SET "status" = $7, "errorCode" = $1, "leaseOwner" = NULL,
        "leaseToken" = NULL, "leaseUntil" = NULL, "updatedAt" = $6::timestamp
    WHERE ${owned} RETURNING "id"`, [...params, status]);
  return result.rows.length === 1;
}

/** Manual retry of a failed job is a user decision, so the automatic attempt budget starts over. */
export async function retryTextJob(sql: TextArtifactSql, workspaceId: string, jobId: string, now: Date): Promise<boolean> {
  if (!Number.isFinite(now.getTime())) throw new Error('INVALID_RETRY_TIME');
  const result = await sql.query(`UPDATE "cohort_text_jobs"
    SET "status" = 'queued', "dueAt" = $1::timestamp, "errorCode" = NULL, "attempts" = 0, "updatedAt" = $1::timestamp
    WHERE "workspaceId" = $2 AND "id" = $3 AND "status" = 'failed'
    RETURNING "id"`, [now.toISOString(), workspaceId, jobId]);
  return result.rows.length === 1;
}

/** Source version changes revoke all unaccepted jobs for the superseded version. */
export async function supersedeTextSourceJobs(sql: TextArtifactSql, workspaceId: string, sourceId: string, currentVersion: number): Promise<number> {
  const result = await sql.query(`UPDATE "cohort_text_jobs"
    SET "status" = 'superseded', "fence" = "fence" + 1,
        "leaseOwner" = NULL, "leaseToken" = NULL, "leaseUntil" = NULL, "updatedAt" = CURRENT_TIMESTAMP
    WHERE "workspaceId" = $1 AND "sourceId" = $2 AND "sourceVersion" < $3
      AND "status" IN ('queued', 'running', 'failed') RETURNING "id"`,
  [workspaceId, sourceId, currentVersion]);
  return result.rows.length;
}
