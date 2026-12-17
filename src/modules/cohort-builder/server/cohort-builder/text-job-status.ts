import { cohortTextJobViewSchema, cohortWorkspaceSchema, type CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { isBuildComplete } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-state';
import type { TextArtifactSql } from './text-artifacts';
import { planTextJobs } from './text-job-plan';
import type { TextJobTransactionPort } from './text-job-scheduler';
import { commitTextProjection } from './text-projection-commit';

/** Current graph only: bounded, no source bodies, no lease tokens or historical jobs. */
export async function textJobStatus(tx: TextArtifactSql, workspaceId: string, state: CohortWorkspace): Promise<CohortWorkspace> {
  const keys = planTextJobs(state).map(item => item.jobKey);
  const rows = await tx.query(`SELECT "id", "sourceId", "stage", "status", "attempts", "errorCode"
    FROM "cohort_text_jobs" WHERE "workspaceId" = $1 AND "jobKey" = ANY($2::text[])
    ORDER BY "createdAt", "id" LIMIT 505`, [workspaceId, keys]);
  // A browser-built (deterministic) build has no job rows by design; keep it ready while its fingerprints still match.
  if (rows.rows.length === 0 && isBuildComplete(state)) return state;
  const jobs = rows.rows.map(row => cohortTextJobViewSchema.parse({ id: row.id, sourceId: row.sourceId, stage: row.stage,
    status: row.status, attempts: Number(row.attempts), error: row.errorCode,
    // Automatic attempts are capped by TEXT_JOB_MAX_ATTEMPTS; a manual retry resets them.
    retryable: row.status === 'failed',
  }));
  const failed = jobs.find(job => job.status === 'failed');
  const canceled = jobs.some(job => job.status === 'canceled');
  const done = jobs.length > 0 && jobs.length === keys.length && jobs.every(job => job.status === 'accepted');
  const pending = jobs.find(job => job.status !== 'accepted');
  return { ...state, sources: state.sources.map(source => {
    const own = jobs.filter(job => job.sourceId === source.id);
    const status = own.some(job => job.status === 'canceled') ? 'stale' : own.some(job => job.status === 'failed') ? 'failed'
      : own.length === (source.input ? 5 : 4) && own.every(job => job.status === 'accepted') ? 'ready'
      : own.some(job => job.status === 'running') ? 'processing' : 'queued';
    return { ...source, state: status };
  }), processing: { ...state.processing, jobs,
    status: failed ? 'failed' : canceled ? 'idle' : done ? 'ready' : jobs.length ? 'queued' : 'idle',
    stage: done || !keys.length ? 'done' : pending?.stage ?? 'assembly',
    error: failed?.error ?? (canceled ? 'PROCESSING_CANCELED' : null),
  } };
}

/** Re-project job status for an active workspace (e.g. after the exhausted-lease sweep). */
export function projectTextJobStatus(port: TextJobTransactionPort, workspaceId: string, reason: string) {
  return port.transaction(async tx => {
    const row = (await tx.query(`SELECT "snapshot", "revision" FROM "interaction_workspaces"
      WHERE "id" = $1 AND "domainId" = 'cohort' AND "lifecycle" = 'active' FOR UPDATE`, [workspaceId])).rows[0];
    if (!row) return false;
    const state = cohortWorkspaceSchema.parse(row.snapshot);
    const next = await textJobStatus(tx, workspaceId, state);
    if (JSON.stringify(next.processing) === JSON.stringify(state.processing)
      && JSON.stringify(next.sources) === JSON.stringify(state.sources)) return false;
    await commitTextProjection(tx, workspaceId, state, next, Number(row.revision),
      `text-status:${reason}:${workspaceId}:${row.revision}`, 'Source processing status refreshed.');
    return true;
  });
}
