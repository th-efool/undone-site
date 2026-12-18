import { computeSourceEvidenceFingerprint as fixtureFingerprint } from '@/src/modules/cohort-builder/shared/cohort-builder/creation-state';
// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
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

  describe('Ready Stage: ReadyStageView Presentation & Actions', () => {
    it('keeps accepted stages inspectable after a fast build without restarting processing', () => {
      fake.state = createReadyWorkspace();
      render(<CohortWorkspacePane onSelectLessonForChat={() => {}} />);
      expect(screen.getByLabelText('Curriculum ready')).toBeTruthy();
      fireEvent.click(screen.getByText('Key ideas').closest('button')!);
      expect(screen.getByRole('heading', { level: 1, name: 'Your cohort is ready' })).toBeTruthy();
      // A finished build skips the "All set" stop and opens the feed review on its own.
      expect(fake.actions).toEqual([{ type: 'open_review' }]);
    });

    it('renders exact Screen 8 presentation matching AFTER specifications', () => {
      const ws = createReadyWorkspace();
      fake.state = ws;

      render(
        <ReadyStageView
          workspace={ws}
          dispatchAction={async (action) => {
            fake.actions.push(action);
            return true;
          }}
        />
      );

      // Header and Rays
      expect(screen.getByText(/Your learning experience is ready/i)).toBeTruthy();
      expect(screen.getByRole('heading', { level: 1, name: /All set/i })).toBeTruthy();
      expect(
        screen.getByText(/I['’]ve turned your material into a learning experience/i)
      ).toBeTruthy();

      // Material summary card
      expect(screen.getByRole('heading', { level: 2, name: 'Distributed Systems Cohort' })).toBeTruthy();
      expect(screen.getByText(/1 source · 1 learning piece · 2 lessons/i)).toBeTruthy();
      expect(screen.getByText('Processed')).toBeTruthy();

      // 4 Feature cards
      expect(screen.getByText('Learning pieces')).toBeTruthy();
      expect(screen.getByText('Source evidence')).toBeTruthy();
      expect(screen.getByText('Learning objectives')).toBeTruthy();
      expect(screen.getByText('Private by default')).toBeTruthy();

      // Notes row
      expect(screen.getByText('Your material')).toBeTruthy();
      expect(screen.getByText('Your own pace')).toBeTruthy();
      expect(screen.getByText('Review first, if you like')).toBeTruthy();

      // CTAs
      expect(screen.getByRole('button', { name: /Start learning/i })).toBeTruthy();
      expect(screen.getByRole('button', { name: /Review & polish/i })).toBeTruthy();
      expect(screen.getByRole('button', { name: /Back to material/i })).toBeTruthy();
    });

    it('dispatches open_review when clicking Review & polish', async () => {
      const ws = createReadyWorkspace();
      fake.state = ws;

      render(
        <ReadyStageView
          workspace={ws}
          dispatchAction={async (action) => {
            fake.actions.push(action);
            return true;
          }}
        />
      );

      const reviewBtn = screen.getByRole('button', { name: /Review & polish/i });
      await act(async () => {
        fireEvent.click(reviewBtn);
      });

      expect(fake.actions).toEqual([{ type: 'open_review' }]);
    });

    it('Start learning releases privately and opens /play without journey actions', async () => {
      const ws = createReadyWorkspace();
      fake.state = ws;
      const navigate = vi.fn();
      const onReleased = vi.fn();
      const originalFetch = global.fetch;
      const receipt = { effectKey: 'e'.repeat(64), cohortId: 'cohort-9', workspaceId: 'ws', contentHash: 'a'.repeat(64), mode: 'private_activation', releasedAt: '2026-11-29T00:00:00.000Z', destinationUrl: '/play?cohort=cohort-9' };
      global.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true, receipt, revision: 3 }) }) as Response);
      try {
        render(
          <ReadyStageView
            workspace={ws}
            workspaceId="ws"
            revision={2}
            onNavigateToDestination={navigate}
            onReleased={onReleased}
            dispatchAction={async (action) => {
              fake.actions.push(action);
              return true;
            }}
          />
        );
        await act(async () => {
          fireEvent.click(screen.getByRole('button', { name: /Start learning/i }));
        });
        expect(JSON.parse((global.fetch as any).mock.calls[0][1].body)).toEqual({ mode: 'private_activation', expectedRevision: 2 });
        expect(onReleased).toHaveBeenCalledWith(receipt);
        expect(navigate).toHaveBeenCalledWith('/play?cohort=cohort-9');
        expect(fake.actions).toEqual([]);
      } finally {
        global.fetch = originalFetch;
      }
    });

    it('dispatches back_to_starting_point when clicking Back to material', async () => {
      const ws = createReadyWorkspace();
      fake.state = ws;

      render(
        <ReadyStageView
          workspace={ws}
          dispatchAction={async (action) => {
            fake.actions.push(action);
            return true;
          }}
        />
      );

      const backBtn = screen.getByRole('button', { name: /Back to material/i });
      await act(async () => {
        fireEvent.click(backBtn);
      });

      expect(fake.actions).toEqual([
        { type: 'open_materials' },
      ]);
    });
  });
});

// Completed fixtures carry real source identity; negative tests mutate after construction.
function currentFixture<T extends import('@/src/modules/cohort-builder/shared/cohort-builder/contracts').CohortWorkspace>(workspace:T):T {
  if (workspace.processing.status === 'ready' && workspace.processing.sourceFingerprint) workspace.processing.sourceFingerprint = fixtureFingerprint(workspace);
  return workspace;
}
