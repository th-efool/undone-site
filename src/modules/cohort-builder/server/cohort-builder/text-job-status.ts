import { cohortTextJobViewSchema, cohortWorkspaceSchema, type CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { settleBuildLifecycle } from '@/src/modules/cohort-builder/shared/cohort-builder/build-lifecycle';
import type { TextArtifactSql } from './text-artifacts';
import { planTextJobs } from './text-job-plan';
import type { TextJobTransactionPort } from './text-job-scheduler';
import { commitTextProjection } from './text-projection-commit';

/** Loads the current graph's job rows (bounded, no source bodies or lease tokens) and settles the workspace. */
export async function textJobStatus(tx: TextArtifactSql, workspaceId: string, state: CohortWorkspace): Promise<CohortWorkspace> {
  const planned = planTextJobs(state);
  const plannedPerSource = new Map<string, number>();
  for (const intent of planned) {
    if (intent.sourceId !== null) plannedPerSource.set(intent.sourceId, (plannedPerSource.get(intent.sourceId) ?? 0) + 1);
  }
  const rows = await tx.query(`SELECT "id", "sourceId", "stage", "status", "attempts", "errorCode"
    FROM "cohort_text_jobs" WHERE "workspaceId" = $1 AND "jobKey" = ANY($2::text[])
    ORDER BY "createdAt", "id" LIMIT 505`, [workspaceId, planned.map(item => item.jobKey)]);
  const jobs = rows.rows.map(row => cohortTextJobViewSchema.parse({ id: row.id, sourceId: row.sourceId, stage: row.stage,
    status: row.status, attempts: Number(row.attempts), error: row.errorCode,
    // Automatic attempts are capped by TEXT_JOB_MAX_ATTEMPTS; a manual retry resets them.
    retryable: row.status === 'failed',
  }));
  return settleBuildLifecycle(state, { jobs, plannedTotal: planned.length, plannedPerSource });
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
