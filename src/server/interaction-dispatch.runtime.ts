import 'server-only';
import { randomUUID } from 'node:crypto';
import { start } from 'workflow/api';
import { prisma } from './infrastructure/db/postgres/client';
import { runDurableInteractionQueue } from './interaction.workflow';
import { textDriver } from '../modules/cohort-builder/server/cohort-builder/text-driver';
import { devLogger } from '@/src/shared/lib/dev-logger';

/** Upper bound for the post-response assistant drain; long text jobs never run here. */
export const AFTER_RESPONSE_BUDGET_MS = 50_000;

/**
 * The durable workflow is compiled into every build except the local `next dev` server
 * (see next.config.ts), where scripts/dev.mjs runs the standalone interaction worker instead.
 */
function durableWorkflowAvailable(): boolean {
  if (textDriver() !== 'durable') return false;
  return process.env.VERCEL === '1' || process.env.NODE_ENV !== 'development';
}

/** A persisted wake-up survives HTTP completion; one workflow drains the leased queue. */
export async function dispatchInteractionExecution(workspaceId?: string) {
  if (process.env.DATABASE_URL && process.env.NODE_ENV !== 'test') {
    const runWorker = async () => {
      try {
        const { runInteractionWorkerLoop } = await import('./interaction-worker');
        // Assistant runs only (durable: null). Durable text jobs can take minutes and belong to
        // the workflow or the standalone worker, not to a request's after() window.
        await runInteractionWorkerLoop({ maxIterations: 5, pollIntervalMs: 50, durable: null },
          AbortSignal.timeout(AFTER_RESPONSE_BUDGET_MS));
      } catch (error) { devLogger.error('InteractionDispatch', 'worker_failed', error); }
    };

    try {
      const { after } = await import('next/server');
      after(runWorker);
    } catch {
      void runWorker();
    }
  }

  if (!durableWorkflowAvailable()) {
    return;
  }
  const token = randomUUID();
  const dispatchKey = workspaceId ? `cohort-queue:${workspaceId}` : 'cohort-queue';
  const reserved = await prisma.$queryRaw<Array<{ token: string }>>`
    INSERT INTO interaction_workflow_dispatches (id, token, "leaseUntil", "updatedAt")
    VALUES (${dispatchKey}, ${token}, CURRENT_TIMESTAMP + interval '30 seconds', CURRENT_TIMESTAMP)
    ON CONFLICT (id) DO UPDATE SET token=EXCLUDED.token, "leaseUntil"=EXCLUDED."leaseUntil", "updatedAt"=CURRENT_TIMESTAMP
    WHERE interaction_workflow_dispatches."leaseUntil" < CURRENT_TIMESTAMP
    RETURNING token`;
  if (!reserved.length) return;
  try {
    await start(runDurableInteractionQueue, [token]);
  } catch (error) {
    await prisma.$executeRaw`DELETE FROM interaction_workflow_dispatches WHERE id=${dispatchKey} AND token=${token}`;
    throw error;
  }
}

/** For callers that already committed: a dispatch failure must never turn success into an error. */
export async function dispatchInteractionExecutionSafely(workspaceId?: string): Promise<void> {
  try {
    await dispatchInteractionExecution(workspaceId);
  } catch (error) {
    devLogger.error('InteractionDispatch', 'dispatch_failed_after_commit', { workspaceId, error });
  }
}
