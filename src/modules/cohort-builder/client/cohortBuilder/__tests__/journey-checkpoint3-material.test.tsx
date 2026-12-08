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
    workspaceId: 'ws-test-checkpoint3',
    revision: 2,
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

vi.mock('@/src/client/lib/sourceExtractors/webClientExtractor', () => ({
  extractWebClient: vi.fn().mockResolvedValue({
    text: 'Extracted web content',
    locations: [{ start: 0, end: 20 }],
    provenance: { parserVersion: 'test', rawChecksum: 'b'.repeat(64), scope: 'main_article' },
    checksum: 'b'.repeat(64),
  }),
}));

vi.mock('@/src/client/lib/sourceExtractors/youtubeClientExtractor', () => ({
  extractYoutubeClient: vi.fn().mockResolvedValue({
    text: 'Extracted youtube transcript',
    locations: [{ start: 0, end: 28 }],
    provenance: { parserVersion: 'test', rawChecksum: 'c'.repeat(64), scope: 'video_observation' },
    checksum: 'c'.repeat(64),
  }),
}));

import { CohortWorkspacePane } from '../CohortWorkspacePane';

function createMaterialWorkspace(overrides?: Partial<CohortWorkspace>): CohortWorkspace {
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
      generation: 1,
      sourceFingerprint: null,
      error: null,
    },
    journey: {
      version: 1,
      step: 'material_input',
      branch: 'have_material',
      processingStarted: false,
      intentVersion: 0,
    },
    ...overrides,
  });
}

describe('Checkpoint 3: Client MaterialStageView & Workspace Pane Suite', () => {
  beforeEach(() => {
    fake.actions = [];
    fake.succeeds = true;
    fake.session = {
      status: 'authenticated',
      data: { user: { id: 'owner-alice' } },
    };
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  // MaterialStageView behaviour (paste, upload, playlists, primary action) is
  // covered in material-stage-view.test.tsx; this suite keeps the pane wiring.
  it('renders the shared Sources view for material_input', () => {
    fake.state = createMaterialWorkspace();
    render(<CohortWorkspacePane onSelectLessonForChat={() => undefined} />);
    expect(screen.getByRole('region', { name: 'Your sources' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Build my cohort' })).toBeTruthy();
  });

  it('10. CohortWorkspacePane: renders top starting point tabs without a separate back arrow', async () => {
    fake.state = createMaterialWorkspace();
    render(<CohortWorkspacePane onSelectLessonForChat={() => undefined} />);

    const tab1 = screen.getByRole('button', { name: 'I already have material' });
    const tab2 = screen.getByRole('button', { name: 'Start with a goal' });

    expect(tab1).toBeTruthy();
    expect(tab2).toBeTruthy();
    expect(tab1.getAttribute('aria-pressed')).toBe('true');

    expect(screen.queryByRole('button', { name: 'Back to starting point' })).toBeNull();
    await act(async () => {
      fireEvent.click(tab1);
    });
    expect(fake.actions).toEqual([]);
  });

  it('11. CohortWorkspacePane: switches starting point tab with one choose_starting_point action', async () => {
    fake.state = createMaterialWorkspace();
    render(<CohortWorkspacePane onSelectLessonForChat={() => undefined} />);

    const tabFind = screen.getByRole('button', { name: 'Start with a goal' });
    await act(async () => {
      fireEvent.click(tabFind);
    });

    expect(fake.actions).toEqual([{
      type: 'choose_starting_point',
      choice: 'find_material',
    }]);
  });

  it('12. CohortWorkspacePane: suppresses stepper nav during material_input stage', () => {
    fake.state = createMaterialWorkspace();
    render(<CohortWorkspacePane onSelectLessonForChat={() => undefined} />);

    expect(screen.queryByRole('list', { name: 'Creation journey progress' })).toBeNull();
  });
});
