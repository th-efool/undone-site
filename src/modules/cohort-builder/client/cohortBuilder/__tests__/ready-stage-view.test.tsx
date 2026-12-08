// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  cohortWorkspaceSchema,
  type CohortWorkspace,
  type CohortAction,
} from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { computeSourceEvidenceFingerprint } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-state';
import { ReadyStageView } from '../stages/ReadyStageView';

function createReadyWorkspace(overrides?: Partial<CohortWorkspace>): CohortWorkspace {
  const workspace = cohortWorkspaceSchema.parse({
    schemaVersion: 1,
    title: 'Ready Cohort Test',
    intent: 'Master Distributed Systems',
    audience: 'Engineers',
    dailyMinutes: 30,
    lessons: [
      {
        id: 'lesson-1',
        version: 1,
        title: 'Introduction to Consensus',
        objective: 'Understand Paxos and Raft fundamentals',
        sourceChunkIds: [],
        pinned: false,
      },
    ],
    sources: [
      {
        id: 'src-1',
        version: 1,
        label: 'Consensus Video',
        text: 'retained transcript',
        checksum: null,
        state: 'ready',
        input: { kind: 'youtube', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', mode: 'video_observation' },
      },
    ],
    chunks: [
      {
        id: 'chk-1',
        sourceId: 'src-1',
        sourceVersion: 1,
        start: 0,
        end: 100,
        text: 'chunk 1 text',
        checksum: 'a'.repeat(64),
      },
    ],
    understanding: [],
    analyses: [],
    processing: {
      status: 'ready',
      stage: 'done',
      generation: 1,
      sourceFingerprint: 'fp-123',
      error: null,
    },
    journey: {
      version: 1,
      step: 'ready',
      branch: 'have_material',
      processingStarted: true,
      intentVersion: 0,
    },
    ...overrides,
  });
  if (workspace.processing.status === 'ready') workspace.processing.sourceFingerprint = computeSourceEvidenceFingerprint(workspace);
  return workspace;
}

describe('ReadyStageView (Incident G2 Back repair and Action Gates)', () => {
  let dispatchedActions: CohortAction[] = [];
  let actionResults: Record<string, boolean> = {};

  beforeEach(() => {
    dispatchedActions = [];
    actionResults = {};
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const mockDispatchAction = async (action: CohortAction): Promise<boolean> => {
    dispatchedActions.push(action);
    if (action.type in actionResults) {
      return actionResults[action.type];
    }
    return true;
  };

  it('1. Incomplete build: Back dispatches one materials navigation command', async () => {
    // Incomplete build: processing.status is 'queued' or 'processing', lessons may be empty
    const ws = createReadyWorkspace({
      lessons: [],
      processing: {
        status: 'queued',
        stage: 'acquisition',
        generation: 1,
        sourceFingerprint: null,
        error: null,
      },
    });

    render(<ReadyStageView workspace={ws} dispatchAction={mockDispatchAction} />);

    // Shows "Build not complete"
    expect(screen.getByText('Build not complete')).toBeTruthy();

    // Primary action and review buttons are disabled
    const feedBtn = screen.getByRole('button', { name: /Start learning/i });
    const reviewBtn = screen.getByRole('button', { name: /Review & polish/i });
    expect((feedBtn as HTMLButtonElement).disabled).toBe(true);
    expect((reviewBtn as HTMLButtonElement).disabled).toBe(true);
    // A disabled primary action always says why.
    expect(screen.getByText('Available when your cohort finishes building.')).toBeTruthy();

    // Back to material button is NOT disabled
    const backBtn = screen.getByRole('button', { name: /Back to material/i });
    expect((backBtn as HTMLButtonElement).disabled).toBe(false);

    // Clicking Back dispatches both actions sequentially
    await act(async () => {
      fireEvent.click(backBtn);
    });

    expect(dispatchedActions).toEqual([
      { type: 'open_materials' },
    ]);
  });

  it('2. Failed materials navigation does not dispatch a follow-up command', async () => {
    actionResults['open_materials'] = false;

    const ws = createReadyWorkspace({
      lessons: [],
      processing: {
        status: 'queued',
        stage: 'acquisition',
        generation: 1,
        sourceFingerprint: null,
        error: null,
      },
    });

    render(<ReadyStageView workspace={ws} dispatchAction={mockDispatchAction} />);

    const backBtn = screen.getByRole('button', { name: /Back to material/i });
    await act(async () => {
      fireEvent.click(backBtn);
    });

    // First action was dispatched, second was aborted
    expect(dispatchedActions).toEqual([{ type: 'open_materials' }]);
  });

  it('3. When ready is true, Start learning and Review & polish are enabled; review dispatches open_review', async () => {
    const ws = createReadyWorkspace();
    render(<ReadyStageView workspace={ws} dispatchAction={mockDispatchAction} />);

    expect(screen.getByText('Processed')).toBeTruthy();

    const startBtn = screen.getByRole('button', { name: /Start learning/i });
    const reviewBtn = screen.getByRole('button', { name: /Review & polish/i });

    expect((startBtn as HTMLButtonElement).disabled).toBe(false);
    expect((reviewBtn as HTMLButtonElement).disabled).toBe(false);

    await act(async () => {
      fireEvent.click(reviewBtn);
    });

    expect(dispatchedActions).toEqual([{ type: 'open_review' }]);
  });

  it('4. Header copy is truthful based on ready state', () => {
    // Incomplete build
    const wsIncomplete = createReadyWorkspace({
      lessons: [],
      processing: { status: 'queued', stage: 'acquisition', generation: 1, sourceFingerprint: null, error: null },
    });
    const { unmount } = render(<ReadyStageView workspace={wsIncomplete} dispatchAction={mockDispatchAction} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('In progress.');
    expect(screen.getByText('Building your curriculum')).toBeTruthy();
    unmount();

    // Complete build
    const wsComplete = createReadyWorkspace();
    render(<ReadyStageView workspace={wsComplete} dispatchAction={mockDispatchAction} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('All set.');
    expect(screen.getByText('Your learning experience is ready')).toBeTruthy();
  });

  it('5. Start learning shows an inline error with Retry when the release fails, and never dispatches journey actions', async () => {
    const originalFetch = global.fetch;
    const receipt = { effectKey: 'e'.repeat(64), cohortId: 'cohort-1', workspaceId: 'ws', contentHash: 'a'.repeat(64), mode: 'private_activation', releasedAt: '2026-11-29T00:00:00.000Z', destinationUrl: '/play?cohort=cohort-1' };
    const responses = [
      { ok: false, status: 409, body: { code: 'STALE_WORKSPACE', message: 'STALE_WORKSPACE: revision mismatch' } },
      { ok: true, status: 200, body: { success: true, receipt, revision: 4 } },
    ];
    global.fetch = vi.fn(async () => {
      const next = responses.shift()!;
      return { ok: next.ok, status: next.status, json: async () => next.body } as Response;
    });
    const navigate = vi.fn();
    try {
      render(<ReadyStageView workspace={createReadyWorkspace()} workspaceId="ws" dispatchAction={mockDispatchAction} onNavigateToDestination={navigate} />);
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Start learning/i }));
      });
      const alert = screen.getByRole('alert');
      expect(alert.textContent).toContain('Your cohort changed a moment ago');
      expect(alert.textContent).not.toContain('STALE_WORKSPACE');
      expect(navigate).not.toHaveBeenCalled();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
      });
      expect(navigate).toHaveBeenCalledWith('/play?cohort=cohort-1');
      expect(dispatchedActions).toEqual([]);
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('6. Already released: Start learning goes straight to /play without another release', async () => {
    const originalFetch = global.fetch;
    global.fetch = vi.fn();
    const navigate = vi.fn();
    try {
      const ws = createReadyWorkspace({ release: { status: 'released', mode: 'private_activation', cohortId: 'cohort-7' } });
      render(<ReadyStageView workspace={ws} workspaceId="ws" dispatchAction={mockDispatchAction} onNavigateToDestination={navigate} />);
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Start learning/i }));
      });
      expect(global.fetch).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith('/play?cohort=cohort-7');
    } finally {
      global.fetch = originalFetch;
    }
  });
});
