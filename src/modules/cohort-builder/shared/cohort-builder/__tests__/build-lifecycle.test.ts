import { describe, expect, it } from 'vitest';
import { initialCohort } from '../intake';
import { runDeterministicPipeline } from '../client-pipeline';
import { settleBuildLifecycle, upgradeBuildInputRecord } from '../build-lifecycle';
import {
  computeBuildInputFingerprint,
  computeLegacyBuildInputFingerprint,
  isBuildComplete,
  validateWorkspaceInvariants,
} from '../creation-state';

const TEXT = 'Distributed systems coordinate multiple computers using messages and shared protocols.';

function ready() {
  const ws = initialCohort('Learn distributed systems');
  ws.sources = [{ id: 's', version: 0, label: 'Notes', text: TEXT, checksum: null, state: 'ready', locations: [{ start: 0, end: TEXT.length }] }];
  return runDeterministicPipeline(ws);
}

describe('settleBuildLifecycle', () => {
  it('keeps an accepted build ready through lesson curation', () => {
    const ws = ready();
    ws.lessons[0] = { ...ws.lessons[0], title: 'Curated', manualOverride: true, pinned: true };
    const settled = settleBuildLifecycle(ws);
    expect(isBuildComplete(settled)).toBe(true);
    expect(settled.journey?.step).toBe('ready');
  });

  it('withdraws a ready claim whose inputs changed and moves the journey back to processing', () => {
    const ws = ready();
    ws.audience = 'Experts';
    const settled = settleBuildLifecycle(ws);
    expect(settled.processing).toMatchObject({ status: 'queued', stage: 'acquisition' });
    expect(settled.journey?.step).toBe('processing');
    expect(validateWorkspaceInvariants(settled).valid).toBe(true);
  });

  it('never reports ready from job rows alone', () => {
    const ws = ready();
    ws.processing.sourceFingerprint = null;
    ws.processing.status = 'queued';
    const jobs = [{ id: 'j1', sourceId: 's', stage: 'acquisition' as const, status: 'accepted' as const, attempts: 1, error: null, retryable: false }];
    const settled = settleBuildLifecycle(ws, { jobs, plannedTotal: 1, plannedPerSource: new Map([['s', 1]]) });
    expect(settled.processing.status).toBe('queued');
    expect(settled.journey?.step).toBe('processing');
  });

  it('returns a published cohort whose release was invalidated to review', () => {
    const ws = ready();
    ws.journey!.step = 'published';
    ws.release = { status: 'draft' };
    expect(settleBuildLifecycle(ws).journey?.step).toBe('ready');
    ws.audience = 'Experts';
    expect(settleBuildLifecycle(ws).journey?.step).toBe('review');
  });

  it('upgrades a legacy build-input record without touching other fields', () => {
    const ws = ready();
    ws.processing.buildInputFingerprint = computeLegacyBuildInputFingerprint(ws);
    const upgraded = upgradeBuildInputRecord(ws);
    expect(upgraded.processing.buildInputFingerprint).toBe(computeBuildInputFingerprint(ws));
    expect({ ...upgraded.processing, buildInputFingerprint: undefined }).toEqual({ ...ws.processing, buildInputFingerprint: undefined });
  });
});
