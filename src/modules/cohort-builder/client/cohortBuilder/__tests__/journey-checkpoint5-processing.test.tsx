import { computeSourceEvidenceFingerprint as fixtureFingerprint } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-state';
// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  cohortWorkspaceSchema,
  type CohortWorkspace,
} from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';

const fake = vi.hoisted(() => ({
  state: null as CohortWorkspace | null,
  actions: [] as any[],
  succeeds: true,
  session: {
    status: 'authenticated',
    data: { user: { id: 'owner-alice' } },
  } as { status: string; data: any },
}));

vi.mock('next-auth/react', () => ({
  useSession: () => fake.session,
}));

vi.mock('@/src/client/interaction/hooks', () => ({
  useWorkspaceConnection: () => 'live',
  useInteractionState: () => ({
    workspaceId: 'ws-test-checkpoint5-proc',
    revision: 1,
    view: fake.state,
  }),
  useWorkspaceView: () => fake.state,
  useDispatchAction: () => async (action: any) => {
    fake.actions.push(action);
    return fake.succeeds;
  },
  useWorkspaceMessages: () => [],
  useSendMessage: () => async () => true,
}));

vi.mock('@/src/client/interaction/provider', () => ({
  InteractionProvider: ({ children }: any) => <>{children}</>,
}));

import { CohortWorkspacePane } from '../CohortWorkspacePane';
import { ReadyStageView } from '../stages/ReadyStageView';

function createProcessingWorkspace(overrides?: Partial<CohortWorkspace>): CohortWorkspace {
  return currentFixture(cohortWorkspaceSchema.parse({
    schemaVersion: 1,
    title: 'Distributed Systems Cohort',
    intent: 'Master Distributed Consensus',
    audience: 'Engineers',
    dailyMinutes: 30,
    lessons: [],
    sources: [
      {
        id: 's1',
        version: 0,
        label: 'Consensus Guide.pdf',
        text: 'Raft quorums intersect and logs replicate entries in order.',
        checksum: 'a'.repeat(64),
        state: 'processing',
      },
    ],
    chunks: [
      {
        id: 'c1',
        sourceId: 's1',
        sourceVersion: 0,
        start: 0,
        end: 50,
        text: 'Raft quorums intersect and logs replicate entries in order.',
        checksum: 'b'.repeat(64),
      },
    ],
    understanding: [
      {
        sourceId: 's1',
        sourceVersion: 0,
        topics: ['Quorum intersection', 'Leader election'],
      },
    ],
    analyses: [
      {
        chunkId: 'c1',
        summary: 'Overview of consensus protocols and quorums.',
        question: 'Why do write and read quorums need to intersect?',
      },
    ],
    processing: {
      status: 'processing',
      stage: 'chunking',
      generation: 1,
      sourceFingerprint: null,
      error: null,
      jobs: [
        {
          id: 'j-und',
          sourceId: 's1',
          stage: 'understanding',
          status: 'accepted',
          attempts: 1,
          error: null,
          retryable: false,
        },
        {
          id: 'j-chk',
          sourceId: 's1',
          stage: 'chunking',
          status: 'running',
          attempts: 1,
          error: null,
          retryable: true,
        },
      ],
    },
    journey: {
      version: 1,
      step: 'processing',
      branch: 'have_material',
      processingStarted: true,
      intentVersion: 0,
    },
    ...overrides,
  }));
}

function createReadyWorkspace(overrides?: Partial<CohortWorkspace>): CohortWorkspace {
  return currentFixture(cohortWorkspaceSchema.parse({
    schemaVersion: 1,
    title: 'Distributed Systems Cohort',
    intent: 'Master Distributed Consensus',
    audience: 'Engineers',
    dailyMinutes: 30,
    sources: [
      {
        id: 's1',
        version: 0,
        label: 'Consensus Guide.pdf',
        text: 'Raft quorums intersect and logs replicate entries in order.',
        checksum: 'a'.repeat(64),
        state: 'ready',
      },
    ],
    chunks: [
      {
        id: 'c1',
        sourceId: 's1',
        sourceVersion: 0,
        start: 0,
        end: 50,
        text: 'Raft quorums intersect and logs replicate entries in order.',
        checksum: 'b'.repeat(64),
      },
    ],
    understanding: [
      {
        sourceId: 's1',
        sourceVersion: 0,
        topics: ['Quorum intersection', 'Leader election'],
      },
    ],
    analyses: [
      {
        chunkId: 'c1',
        summary: 'Overview of consensus protocols and quorums.',
        question: 'Why do write and read quorums need to intersect?',
      },
    ],
    lessons: [
      {
        id: 'l1',
        version: 0,
        title: 'Understanding Raft Quorums',
        objective: 'Learn why write and read quorums must overlap.',
        pinned: false,
        sourceChunkIds: ['c1'],
      },
      {
        id: 'l2',
        version: 0,
        title: 'Leader Election & Heartbeats',
        objective: 'Understand term numbers and randomized timeouts.',
        pinned: true,
        sourceChunkIds: ['c1'],
      },
    ],
    processing: {
      status: 'ready',
      stage: 'done',
      generation: 1,
      sourceFingerprint: 'fp-1234',
      error: null,
      jobs: [
        { id: 'j-und', sourceId: 's1', stage: 'understanding', status: 'accepted', attempts: 1, error: null, retryable: false },
        { id: 'j-chk', sourceId: 's1', stage: 'chunking', status: 'accepted', attempts: 1, error: null, retryable: false },
        { id: 'j-ana', sourceId: 's1', stage: 'analysis', status: 'accepted', attempts: 1, error: null, retryable: false },
        { id: 'j-asm', sourceId: null, stage: 'assembly', status: 'accepted', attempts: 1, error: null, retryable: false },
      ],
    },
    journey: {
      version: 1,
      step: 'ready',
      branch: 'have_material',
      processingStarted: true,
      intentVersion: 0,
    },
    ...overrides,
  }));
}

describe('Journey Checkpoint 5: Processing and Ready Stages UI', () => {
  beforeEach(() => {
    fake.state = null;
    fake.actions = [];
    fake.succeeds = true;
  });

  afterEach(() => {
    cleanup();
  });

  describe('Processing Stage: Derivation & Rendering', () => {
    it('renders ChunkingStageView when chunking job is active', () => {
      const ws = createProcessingWorkspace();
      fake.state = ws;

      render(
        <CohortWorkspacePane onSelectLessonForChat={() => {}} />
      );

      // Verify active chunking presentation is mounted
      expect(screen.getByRole('heading', { level: 1, name: 'Building your cohort…' })).toBeTruthy();
      expect(screen.getByText('Finding key ideas').closest('li')!.getAttribute('data-status')).toBe('running');
      // Verify stepper shows progress in plain words
      expect(screen.getAllByText(/Reading/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Key ideas/).length).toBeGreaterThan(0);
    });

    it('renders UnderstandingStageView when understanding job is running', () => {
      const ws = createProcessingWorkspace({
        processing: {
          status: 'processing',
          stage: 'understanding',
          generation: 1,
          sourceFingerprint: null,
          error: null,
          jobs: [
            {
              id: 'j-und',
              sourceId: 's1',
              stage: 'understanding',
              status: 'running',
              attempts: 1,
              error: null,
              retryable: true,
            },
          ],
        },
      });
      fake.state = ws;

      render(
        <CohortWorkspacePane onSelectLessonForChat={() => {}} />
      );

      expect(screen.getByRole('heading', { level: 1, name: 'Building your cohort…' })).toBeTruthy();
      expect(screen.getByText('Reading your material').closest('li')!.getAttribute('data-status')).toBe('running');
    });
  });

  describe('Processing Stage: Stepper Inspection', () => {
    it('allows inspecting completed understanding stage without mutating workspace or dispatching actions', async () => {
      const ws = createProcessingWorkspace();
      fake.state = ws;

      render(
        <CohortWorkspacePane onSelectLessonForChat={() => {}} />
      );

      // Active is chunking (shared building view)
      expect(screen.getByRole('heading', { level: 1, name: 'Building your cohort…' })).toBeTruthy();

      // Click on completed "Understanding" step in stepper
      const stepItem = screen.getByText('Reading').closest('button') ?? screen.getByText('Reading').closest('li')!;
      await act(async () => {
        fireEvent.click(stepItem);
      });

      // Inspection banner appears
      const banner = screen.getByTestId('stage-inspection-banner');
      expect(banner.textContent).toContain('Reading');
      expect(banner.textContent).toContain('Back to current step');

      // Every build stage shares one view, so inspection keeps it on screen
      expect(screen.getByRole('heading', { level: 1, name: 'Building your cohort…' })).toBeTruthy();

      // No actions were dispatched by inspection
      expect(fake.actions).toHaveLength(0);

      // Click return to active stage
      const returnBtn = screen.getByRole('button', { name: /Back to current step/i });
      await act(async () => {
        fireEvent.click(returnBtn);
      });

      // Banner is dismissed and the building view remains
      expect(screen.queryByTestId('stage-inspection-banner')).toBeNull();
      expect(screen.getByRole('heading', { level: 1, name: 'Building your cohort…' })).toBeTruthy();
      expect(fake.actions).toHaveLength(0);
    });
  });

  describe('Ready Stage: ReadyStageView', () => {
    it('a finished build stops on the ready page and waits for the learner', async () => {
      fake.state = createReadyWorkspace();
      render(<CohortWorkspacePane onSelectLessonForChat={() => {}} />);
      expect(screen.getByRole('heading', { level: 1, name: /Your cohort is ready/i })).toBeTruthy();
      expect(screen.queryByText(/All set/i)).toBeNull();
      await new Promise(resolve => setTimeout(resolve, 50));
      expect(fake.actions).toEqual([]);
    });

    it('shows the seasons, the numbers and opens the feed review', async () => {
      const ws = createReadyWorkspace();
      const onAsk = vi.fn();
      render(<ReadyStageView workspace={ws} onAskUndone={onAsk} dispatchAction={async action => { fake.actions.push(action); return true; }} />);
      expect(screen.getByText('Season 1')).toBeTruthy();
      expect(screen.getByText('Moments').previousSibling).toBeNull();
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: /See your feed/i })); });
      expect(fake.actions).toEqual([{ type: 'open_review' }]);
      fireEvent.click(screen.getByRole('button', { name: /Ask Undone to tweak it/i }));
      expect(onAsk).toHaveBeenCalledOnce();
    });

    it('keeps See your feed disabled until the build is complete', () => {
      const ws = createReadyWorkspace({ lessons: [], processing: { status: 'queued', stage: 'acquisition', generation: 1, sourceFingerprint: null, error: null } });
      render(<ReadyStageView workspace={ws} dispatchAction={async () => true} />);
      expect((screen.getByRole('button', { name: /See your feed/i }) as HTMLButtonElement).disabled).toBe(true);
    });
  });
});

// Completed fixtures carry real source identity; negative tests mutate after construction.
function currentFixture<T extends import('@/src/modules/cohort-builder/shared/cohort-builder/contracts').CohortWorkspace>(workspace:T):T {
  if (workspace.processing.status === 'ready' && workspace.processing.sourceFingerprint) workspace.processing.sourceFingerprint = fixtureFingerprint(workspace);
  return workspace;
}
