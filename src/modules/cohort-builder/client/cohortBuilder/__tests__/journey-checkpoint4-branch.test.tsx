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
  extractYoutubeClient: vi.fn(),
}));

vi.mock('next-auth/react', () => ({
  useSession: () => fake.session,
}));

vi.mock('@/src/client/interaction/hooks', () => ({
  useWorkspaceConnection: () => 'live',
  useInteractionState: () => ({
    workspaceId: 'ws-test-checkpoint4',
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

vi.mock('@/src/client/lib/sourceExtractors/youtubeClientExtractor', () => ({
  extractYoutubeClient: (...args: unknown[]) => fake.extractYoutubeClient(...args),
}));

import { DiscoveryStageView } from '../stages/DiscoveryStageView';
import { CohortWorkspacePane } from '../CohortWorkspacePane';
import { ChatPane } from '../ChatPane';
import { getActiveStage, getEffectiveStage } from '../stage-selectors';

function createDiscoveryWorkspace(overrides?: Partial<CohortWorkspace>): CohortWorkspace {
  return cohortWorkspaceSchema.parse({
    schemaVersion: 1,
    title: 'Distributed Systems Cohort',
    intent: 'Master Distributed Consensus',
    audience: 'Engineers',
    dailyMinutes: 30,
    lessons: [],
    sources: [],
    chunks: [],
    understanding: [],
    analyses: [],
    processing: {
      status: 'idle',
      stage: 'done',
      generation: 0,
      sourceFingerprint: null,
      error: null,
    },
    journey: {
      version: 1,
      step: 'discovery',
      branch: 'find_material',
      processingStarted: false,
      intentVersion: 0,
    },
    ...overrides,
  });
}

function createGoalWorkspace(overrides?: Partial<CohortWorkspace>): CohortWorkspace {
  return cohortWorkspaceSchema.parse({
    schemaVersion: 1,
    title: 'Distributed Systems Cohort',
    intent: 'Master Distributed Consensus',
    audience: 'Engineers',
    dailyMinutes: 30,
    lessons: [],
    sources: [],
    chunks: [],
    understanding: [],
    analyses: [],
    processing: {
      status: 'idle',
      stage: 'done',
      generation: 0,
      sourceFingerprint: null,
      error: null,
    },
    journey: {
      version: 1,
      step: 'goal_setup',
      branch: 'have_goal',
      processingStarted: false,
      intentVersion: 0,
    },
    ...overrides,
  });
}

describe('Checkpoint 4: Journey Branch UI Suite (Discovery YouTube +/-, WorkspacePane, ChatPane)', () => {
  beforeEach(() => {
    fake.actions = [];
    fake.succeeds = true;
    fake.extractYoutubeClient.mockReset();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          items: [
            {
              id: 'dQw4w9WgXcQ',
              kind: 'video',
              title: 'Raft Consensus Explained',
              channelTitle: 'Distributed Systems Channel',
              description: 'Deep dive into Raft.',
              url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            },
            {
              id: 'pl-1',
              kind: 'playlist',
              title: 'MIT 6.824 Distributed Systems Playlist',
              channelTitle: 'MIT OpenCourseWare',
              description: 'Full lecture series.',
              url: 'https://www.youtube.com/playlist?list=pl-1',
            },
          ],
        }),
      })
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('DiscoveryStageView (shared Sources view with Find for me)', () => {
    const render$ = async (ws: CohortWorkspace, dispatch?: (a: any) => boolean) => {
      const dispatchAction = async (a: any) => {
        fake.actions.push(a);
        return dispatch ? dispatch(a) : true;
      };
      const view = await act(async () => render(<DiscoveryStageView workspace={ws} dispatchAction={dispatchAction} />));
      return { ...view, dispatchAction };
    };

    it('1. Automatically searches videos and playlists for the saved goal and offers Add buttons', async () => {
      await render$(createDiscoveryWorkspace());

      expect(screen.getByRole('heading', { level: 1, name: /Find material for your goal/i })).toBeTruthy();
      expect(screen.getByText('Raft Consensus Explained')).toBeTruthy();
      expect(screen.getByText('MIT 6.824 Distributed Systems Playlist')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Add Raft Consensus Explained' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Add MIT 6.824 Distributed Systems Playlist' })).toBeTruthy();
      expect(fake.actions).toEqual([]);
    });

    it('2. Adds a video, removes it, and builds with begin_material_processing', async () => {
      fake.extractYoutubeClient.mockResolvedValue(null);
      const { rerender, dispatchAction } = await render$(createDiscoveryWorkspace());

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Add Raft Consensus Explained' }));
      });
      expect(fake.actions).toContainEqual({
        type: 'add_youtube_source',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        label: 'Raft Consensus Explained',
        mode: 'video_observation',
      });

      const wsWithSource = createDiscoveryWorkspace({
        sources: [
          {
            id: 'src-yt-1',
            version: 0,
            label: 'Raft Consensus Explained',
            text: '',
            checksum: null,
            state: 'queued',
            input: { kind: 'youtube', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', mode: 'video_observation' },
          },
        ],
      });
      await act(async () => {
        rerender(<DiscoveryStageView workspace={wsWithSource} dispatchAction={dispatchAction} />);
      });

      const build = screen.getByRole('button', { name: 'Build my cohort' }) as HTMLButtonElement;
      expect(build.disabled).toBe(false);
      await act(async () => {
        fireEvent.click(build);
      });
      expect(fake.actions).toContainEqual({ type: 'begin_material_processing' });

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Remove Raft Consensus Explained' }));
      });
      expect(fake.actions).toContainEqual({ type: 'remove_source', sourceId: 'src-yt-1' });
    });

    it('3. Editing and submitting the search never rewrites a saved goal', async () => {
      await render$(createDiscoveryWorkspace());
      const input = screen.getByRole('searchbox', { name: /What do you want to learn/i });
      await act(async () => {
        fireEvent.change(input, { target: { value: 'Learn Rust Async' } });
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Search' }));
      });

      expect(fake.actions.some(a => a.type === 'set_intent')).toBe(false);
      expect(vi.mocked(fetch)).toHaveBeenLastCalledWith('/api/import/youtube/search?q=Learn%20Rust%20Async');
    });
  });

  describe('CohortWorkspacePane integration', () => {
    it('4. Renders DiscoveryStageView without a starting-point fork when journey.step is discovery', async () => {
      fake.state = createDiscoveryWorkspace();
      await act(async () => {
        render(<CohortWorkspacePane onSelectLessonForChat={() => undefined} />);
      });

      expect(screen.getByRole('heading', { level: 1, name: /Find material for your goal/i })).toBeTruthy();
      expect(screen.queryByRole('navigation', { name: 'Starting point' })).toBeNull();
      expect(screen.queryByRole('list', { name: 'Creation journey progress' })).toBeNull();
    });

    it('5. Renders DiscoveryStageView when journey.step is goal_setup and suppresses stepper nav', async () => {
      fake.state = createGoalWorkspace();
      await act(async () => {
        render(<CohortWorkspacePane onSelectLessonForChat={() => undefined} />);
      });

      expect(screen.getByRole('heading', { level: 1, name: /Find material for your goal/i })).toBeTruthy();
      expect(screen.queryByRole('list', { name: 'Creation journey progress' })).toBeNull();
    });
  });

  describe('ChatPane suggestion chips & stage-selectors', () => {
    it('6. Renders discovery suggestion chips during discovery stage', () => {
      fake.state = createDiscoveryWorkspace();
      render(<ChatPane attachedEntity={null} onClearAttachedEntity={() => undefined} />);

      expect(screen.getByRole('button', { name: 'Search again' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Prefer videos' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Provide my sources' })).toBeNull();
    });

    it('7. getActiveStage and getEffectiveStage accurately identify discovery and goal_setup stages', () => {
      const discWs = createDiscoveryWorkspace();
      expect(getActiveStage(discWs)).toBe('discovery');
      expect(getEffectiveStage(discWs, 'chunking')).toBe('discovery');

      const goalWs = createGoalWorkspace();
      expect(getActiveStage(goalWs)).toBe('goal_setup');
      expect(getEffectiveStage(goalWs, 'analysis')).toBe('goal_setup');
    });
  });
});
