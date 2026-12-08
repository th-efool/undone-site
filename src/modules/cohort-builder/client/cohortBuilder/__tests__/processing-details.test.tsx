// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { cohortWorkspaceSchema } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { UnderstandingStageView } from '../stages/UnderstandingStageView';
import { ChunkingStageView } from '../stages/ChunkingStageView';
import { AnalysisStageView } from '../stages/AnalysisStageView';
import { AssemblyStageView } from '../stages/AssemblyStageView';
import { ProcessingFailures } from '../stages/ProcessingFailures';
import { collectKeyIdeas } from '../stages/BuildingStageView';
import { computeSourceEvidenceFingerprint } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-state';

afterEach(cleanup);

function fixture() {
  const text = 'Quorum intersection prevents conflicting writes. Leader election chooses a coordinator.';
  return cohortWorkspaceSchema.parse({ schemaVersion: 1, title: 'Draft Curriculum', intent: 'i want to learn distributed systems', audience: 'Engineers', dailyMinutes: 25, lessons: [],
    sources: [{ id: 'video', version: 1, label: 'Consensus protocols', text, checksum: null, state: 'processing',
      input: { kind: 'youtube', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', mode: 'video_observation' },
      locations: [{ start: 0, end: text.length, startMs: 0, endMs: 120_000 }] }],
    chunks: [{ id: 'chunk', sourceId: 'video', sourceVersion: 1, start: 0, end: text.length, text, checksum: 'a'.repeat(64) }],
    understanding: [{ sourceId: 'video', sourceVersion: 1, topics: ['Quorum intersection', 'Leader election'] }, { sourceId: 'removed', sourceVersion: 0, topics: ['Stale topic'] }],
    analyses: [{ chunkId: 'chunk', summary: 'Quorums keep replicated writes consistent.', question: 'When does quorum overlap matter?' }],
    processing: { status: 'processing', stage: 'analysis', generation: 1, sourceFingerprint: null, error: null,
      jobs: [
        { id: 'u', sourceId: 'video', stage: 'understanding', status: 'accepted', attempts: 1, error: null, retryable: false },
        { id: 'c', sourceId: 'video', stage: 'chunking', status: 'accepted', attempts: 1, error: null, retryable: false },
        { id: 'a', sourceId: 'video', stage: 'analysis', status: 'running', attempts: 1, error: null, retryable: false },
      ] },
  });
}

const JARGON = /chunk|analy[sz]|assembl|pedagog|cognitive load|parser|0\.\d\d/i;

describe('Building your cohort view', () => {
  it('renders the same plain view for every processing stage', () => {
    for (const View of [UnderstandingStageView, ChunkingStageView, AnalysisStageView, AssemblyStageView]) {
      render(<View workspace={fixture()} dispatchAction={async () => true} />);
      expect(screen.getByRole('heading', { level: 1, name: 'Building your cohort…' })).toBeTruthy();
      const steps = screen.getByRole('list', { name: 'Steps' });
      expect(within(steps).getAllByRole('listitem').map(li => li.textContent)).toEqual([
        'Reading your materialDone',
        'Finding key ideasDone',
        'Planning lessonsWorking on it…',
        'Putting it togetherUp next',
      ]);
      cleanup();
    }
  });

  it('shows live key ideas, ignores stale ones, and keeps jargon out of the main view', () => {
    const { container } = render(<UnderstandingStageView workspace={fixture()} dispatchAction={async () => true} />);
    const ideas = screen.getByRole('complementary', { name: 'Key ideas found so far' });
    expect(within(ideas).getByText('Quorum intersection')).toBeTruthy();
    expect(within(ideas).getByText('Leader election')).toBeTruthy();
    expect(screen.queryByText(/Stale topic/)).toBeNull();
    const details = container.querySelector('details')!;
    const visible = Array.from(container.querySelector('section')!.children)
      .filter(el => el !== details)
      .map(el => el.textContent)
      .join(' ');
    expect(visible).not.toMatch(JARGON);
    // Technical detail is collapsed by default.
    expect(details.open).toBe(false);
    expect(within(details).getByText('Consensus protocols')).toBeTruthy();
  });

  it('does not crash when understanding references a removed source', () => {
    const ws = fixture();
    ws.understanding.push({ sourceId: 'gone', sourceVersion: 1, topics: ['Orphan'] });
    expect(collectKeyIdeas(ws).map(i => i.topic)).toEqual(['Quorum intersection', 'Leader election']);
  });

  it('offers Stop and Change sources while running, with no primary action', () => {
    const dispatch = vi.fn(async () => true);
    render(<ChunkingStageView workspace={fixture()} dispatchAction={dispatch} />);
    fireEvent.click(screen.getByRole('button', { name: 'Stop building' }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'cancel_text_processing' });
    fireEvent.click(screen.getByRole('button', { name: 'Add or change sources' }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'open_materials' });
    expect(screen.queryByRole('button', { name: 'Continue building' })).toBeNull();
  });

  it('offers Continue building when paused', () => {
    const ws = fixture();
    ws.processing = { ...ws.processing, status: 'idle', error: 'PROCESSING_CANCELED', jobs: ws.processing.jobs!.map(j => j.status === 'running' ? { ...j, status: 'canceled' as const } : j) };
    const dispatch = vi.fn(async () => true);
    render(<AnalysisStageView workspace={ws} dispatchAction={dispatch} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Building is paused' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue building' }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'retry_processing' });
  });

  it('makes the ready transition obvious with Review my cohort', () => {
    const ws = cohortWorkspaceSchema.parse({ schemaVersion: 1, title: 'Systems', intent: 'Learn', audience: '', dailyMinutes: 20,
      sources: [{ id: 's', version: 0, label: 'Notes', text: 'Quorums overlap.', checksum: 'a'.repeat(64), state: 'ready' }],
      lessons: [{ id: 'l', version: 0, title: 'Quorums', objective: 'Know quorums', sourceChunkIds: [], pinned: false }],
      processing: { status: 'ready', stage: 'done', generation: 1, sourceFingerprint: 'fp', error: null },
      journey: { version: 1, step: 'ready', branch: 'have_material', processingStarted: true, intentVersion: 0 },
    });
    ws.processing.sourceFingerprint = computeSourceEvidenceFingerprint(ws);
    const dispatch = vi.fn(async () => true);
    render(<AssemblyStageView workspace={ws} dispatchAction={dispatch} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Your cohort is ready' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Review my cohort' }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'open_review' });
  });

  it('shows a workspace-level failure with a plain reason and Try again', () => {
    const ws = fixture();
    ws.processing = { status: 'failed', stage: 'chunking', generation: 2, sourceFingerprint: null, error: 'TOO_MANY_CHUNKS' };
    const dispatch = vi.fn(async () => true);
    render(<ChunkingStageView workspace={ws} dispatchAction={dispatch} />);
    expect(screen.getByRole('alert').textContent).toMatch(/too long to turn into lessons in one go/);
    expect(screen.queryByText('TOO_MANY_CHUNKS')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'retry_processing' });
  });
});

describe('ProcessingFailures', () => {
  it('renders only actionable failed jobs, in plain words, with Try again and Skip', () => {
    const workspace = fixture();
    workspace.processing.jobs!.push({ id: 'failed', sourceId: 'video', stage: 'chunking', status: 'failed', attempts: 1, error: 'INTERNAL_CODE', retryable: true });
    const dispatch = vi.fn(async () => true);
    render(<ProcessingFailures workspace={workspace} dispatchAction={dispatch} />);
    const alert = screen.getByRole('alert');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(alert.textContent).not.toMatch(/INTERNAL_CODE|chunking/i);
    expect(alert.textContent).toMatch(/Consensus protocols/);
    fireEvent.click(screen.getByRole('button', { name: 'Try again: Consensus protocols' }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'retry_text_job', jobId: 'failed' });
    fireEvent.click(screen.getByRole('button', { name: 'Skip this source: Consensus protocols' }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'remove_source', sourceId: 'video' });
  });

  it('explains a terminal failure and still offers a way forward', () => {
    const workspace = fixture();
    workspace.processing.jobs!.push({ id: 'terminal', sourceId: null, stage: 'assembly', status: 'failed', attempts: 3, error: 'RETRY_EXHAUSTED', retryable: false });
    const dispatch = vi.fn(async () => true);
    render(<ProcessingFailures workspace={workspace} dispatchAction={dispatch} />);
    expect(screen.getByRole('alert').textContent).toMatch(/We tried several times/);
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'retry_processing' });
  });
});
