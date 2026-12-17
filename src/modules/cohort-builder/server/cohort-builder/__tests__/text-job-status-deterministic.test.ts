import { describe, expect, it } from 'vitest';
import type { CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { initialCohort } from '@/src/modules/cohort-builder/shared/cohort-builder/intake';
import { runDeterministicPipeline } from '@/src/modules/cohort-builder/shared/cohort-builder/client-pipeline';
import { validateWorkspaceInvariants } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-state';
import { sha256 } from '@/src/modules/cohort-builder/shared/cohort-builder/hash';
import type { TextArtifactSql } from '../text-artifacts';
import { textJobStatus } from '../text-job-status';

const text = 'Raft achieves consensus via leader election and log replication. Quorums overlap on every committed entry.';
const emptyJobsTx = { query: async () => ({ rows: [] }) } as unknown as TextArtifactSql;

function deterministicWorkspace(): CohortWorkspace {
  const ws = initialCohort('Master Distributed Consensus');
  ws.audience = 'Systems Engineers';
  ws.dailyMinutes = 30;
  ws.journey = { version: 1, step: 'material_input', branch: 'have_material', processingStarted: true, intentVersion: 0 };
  ws.sources = [{ id: 'src-raft', version: 0, label: 'Raft', text, checksum: sha256(text), state: 'ready', locations: [{ start: 0, end: text.length }] }];
  return runDeterministicPipeline(ws);
}

describe('textJobStatus with a browser-built (deterministic) build', () => {
  it('keeps a complete build with no job rows ready and invariant-valid', async () => {
    const ws = deterministicWorkspace();
    const next = await textJobStatus(emptyJobsTx, 'ws-1', ws);
    expect(next.processing.status).toBe('ready');
    expect(next.sources.every(s => s.state === 'ready')).toBe(true);
    expect(validateWorkspaceInvariants(next).valid).toBe(true);
  });

  it('falls through to the job graph once the build inputs change', async () => {
    const ws = deterministicWorkspace();
    ws.audience = 'Staff Architects';
    const next = await textJobStatus(emptyJobsTx, 'ws-1', ws);
    expect(next.processing.status).not.toBe('ready');
  });
});
