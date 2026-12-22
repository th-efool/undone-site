/** @vitest-environment jsdom */
import React from 'react';
import { cleanup, fireEvent, render as renderBare, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tasksStorageAdapter } from '@/src/client/repositories/tasksStorageAdapter';
import { HomeMobile } from '../HomeMobile';
import type { UseHomeResult } from '@/src/modules/feed-home/client/home/hooks/useHome';
import type { ActiveCohort, PausedCohort } from '@/src/modules/feed-home/client/home/models';

vi.mock('next/image', () => ({
  default: (props: React.ImgHTMLAttributes<HTMLImageElement>) => <span data-testid="mock-img" data-src={props.src} />,
}));
vi.mock('next/link', () => ({
  default: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props}>{children}</a>,
}));
vi.mock('@/src/modules/feed-home/client/home/components/ChannelHub/ChannelHub', () => ({
  ChannelHub: () => <div data-testid="channel-hub">Channel Hub</div>,
}));

const auth = vi.hoisted(() => ({
  signOut: vi.fn(),
  useSession: () => ({ data: { user: { id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com' } }, status: 'authenticated' }),
}));
vi.mock('next-auth/react', () => auth);

const moment = {
  chunkId: 'chunk-4', chunkTitle: 'Feedback loops', chunkOrder: 4, totalChunksInLesson: 9, chunkDuration: '2 min',
  lessonId: 'lesson-1', cohortId: 'active-1',
};

const render = (ui: React.ReactElement) =>
  renderBare(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

function stubFetch(feed: () => Response | Promise<Response>) {
  const fetchMock = vi.fn(async (url: string) =>
    url.startsWith('/api/feed') ? feed() : Response.json({ rooms: [] }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => {
  localStorage.clear();
  auth.signOut.mockClear();
  stubFetch(() => Response.json({ items: [moment], hasMore: false }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const mockActiveCohort: ActiveCohort = {
  id: 'active-1',
  cohortId: 'active-1',
  rank: 1,
  title: 'Active Systems Quest',
  provider: 'MIT',
  thumbnail: '/mit.jpg',
  minutesToday: 10,
  dailyGoalMinutes: 30,
  progressPercent: 50,
  schedule: { days: ['Mon', 'Wed'], label: 'Mon, Wed' },
};

const mockPausedCohort: PausedCohort = {
  id: 'paused-1',
  cohortId: 'paused-1',
  rank: 2,
  title: 'Paused Deep Learning',
  provider: 'DeepLearning.AI',
  thumbnail: '/dl.jpg',
  minutesToday: 0,
  dailyGoalMinutes: 20,
  progressPercent: 20,
  pausedUntil: new Date(Date.now() + 86400000 * 7).toISOString(),
  resumeLabel: 'Resume',
  schedule: { days: ['Fri'], label: 'Fri' },
};

function createMockHomeResult(overrides: Partial<UseHomeResult> = {}): UseHomeResult {
  return {
    loading: false,
    isSyncing: false,
    mutationPending: false,
    syncError: null,
    isAuthenticated: true,
    hero: { title: 'Welcome Back', subtitle: 'Ready to learn?' },
    searchPlaceholder: 'Search cohorts…',
    sections: {
      activeCohorts: { title: 'Subscribed Cohorts' },
      recentlyCompleted: { title: 'Completed Cohorts' },
    },
    summaries: [],
    activeCohorts: [mockActiveCohort],
    continueLater: [mockPausedCohort],
    recentlyCompleted: [],
    actions: {
      pauseActiveCohort: vi.fn(),
      resumePausedCohort: vi.fn(),
      saveLearningSettings: vi.fn(),
      removeSubscribedCohort: vi.fn(),
    },
    ...overrides,
  } as unknown as UseHomeResult;
}

describe('HomeMobile', () => {
  it('renders both active and paused cohorts, showing Resume button for desktop-paused cohort', () => {
    const model = createMockHomeResult();
    render(<HomeMobile model={model} />);

    expect(screen.getByText('Active Systems Quest')).toBeTruthy();
    expect(screen.getByText('Paused Deep Learning')).toBeTruthy();

    const resumeBtn = screen.getByRole('button', { name: 'Resume Paused Deep Learning' });
    expect(resumeBtn).toBeTruthy();
    fireEvent.click(resumeBtn);
    expect(model.actions.resumePausedCohort).toHaveBeenCalledWith('paused-1');
  });

  const manyCohorts = ['Systems', 'Biology', 'Chess'].map((title, index) => ({
    ...mockActiveCohort, id: title, cohortId: title, rank: index + 1, title,
  }));

  it('keeps search behind See all, filtering active and paused cohorts', () => {
    render(<HomeMobile model={createMockHomeResult({ activeCohorts: manyCohorts })} />);
    expect(screen.queryByLabelText('Search cohorts')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'See all' }));
    const searchInput = screen.getByLabelText('Search cohorts');
    fireEvent.change(searchInput, { target: { value: 'deep learning' } });
    expect(screen.queryByRole('link', { name: 'Open Systems' })).toBeNull();
    expect(screen.getByText('Paused Deep Learning')).toBeTruthy();

    fireEvent.change(searchInput, { target: { value: 'nonexistent query xyz' } });
    expect(screen.getByText('No matching cohorts found.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
    expect(screen.getByRole('link', { name: 'Open Systems' })).toBeTruthy();
  });

  it('hides See all when every cohort already fits', () => {
    render(<HomeMobile model={createMockHomeResult()} />);
    expect(screen.queryByRole('button', { name: 'See all' })).toBeNull();
  });

  it('opens with the next moment of the first active cohort and links straight to it', async () => {
    render(<HomeMobile model={createMockHomeResult()} userName="Ada Lovelace" />);
    expect(screen.getByRole('status', { name: 'Loading your next moment' })).toBeTruthy();
    expect(screen.getByText(/^Good (morning|afternoon|evening), Ada$/)).toBeTruthy();

    expect(await screen.findByRole('heading', { level: 1, name: 'Feedback loops' })).toBeTruthy();
    expect(screen.getByText('Moment 4 of 9 • 2 min')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Continue Active Systems Quest' }).getAttribute('href')).toBe(
      '/play?cohort=active-1&lessonId=lesson-1&chunk=chunk-4',
    );
  });

  it('falls back to the cohort itself when the next moment cannot load', async () => {
    stubFetch(() => new Response(null, { status: 503 }));
    render(<HomeMobile model={createMockHomeResult()} />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Active Systems Quest' })).toBeTruthy();
    expect(screen.getByText('50% complete')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Continue Active Systems Quest' }).getAttribute('href')).toBe('/play?cohort=active-1');
  });

  it('offers to resume when every cohort is paused, without asking for a next moment', () => {
    const fetchMock = stubFetch(() => Response.json({ items: [] }));
    const model = createMockHomeResult({ activeCohorts: [] });
    vi.mocked(model.actions.resumePausedCohort).mockResolvedValue(undefined);
    render(<HomeMobile model={model} />);

    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(model.actions.resumePausedCohort).toHaveBeenCalledWith('paused-1');
    expect(fetchMock.mock.calls.some(([url]) => url.startsWith('/api/feed'))).toBe(false);
  });

  it('invites a learner with no cohorts to start one, and an idea fills the prompt', () => {
    render(<HomeMobile model={createMockHomeResult({ activeCohorts: [], continueLater: [] })} />);

    expect(screen.getByRole('heading', { level: 1, name: 'What will you learn first?' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Browse cohorts' }).getAttribute('href')).toBe('/explore');
    fireEvent.click(screen.getByRole('button', { name: 'Cooking basics' }));
    expect((screen.getByLabelText('What do you want to learn about?') as HTMLTextAreaElement).value).toMatch(/home cooking/);
  });

  it('reaches the account and logs out from the hero', async () => {
    render(<HomeMobile model={createMockHomeResult()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Your account' }));

    expect(screen.getByRole('dialog', { name: 'Ada Lovelace' })).toBeTruthy();
    expect(screen.getByText('ada@example.com')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledWith({ callbackUrl: '/' }));
  });

  it('links to study rooms even when the room preview is empty', () => {
    render(<HomeMobile model={createMockHomeResult()} />);
    expect(screen.getByRole('link', { name: /Study rooms/ }).getAttribute('href')).toBe('/studyroom');
  });

  it('shows only the learner\'s own upcoming tasks', async () => {
    const date = new Date(Date.now() + 86400000);
    const task = { id: 't1', title: 'Revise notes', year: date.getFullYear(), month: date.getMonth(), day: date.getDate(), status: 'pending' as const, createdAt: 1 };
    tasksStorageAdapter.saveTasks([task, { ...task, id: 't2', title: 'Old task', year: 2020 }], 'u1');
    render(<HomeMobile model={createMockHomeResult()} />);

    expect(await screen.findByText('Revise notes')).toBeTruthy();
    expect(screen.queryByText('Old task')).toBeNull();
  });

  it('renders ChannelHub component', () => {
    const model = createMockHomeResult();
    render(<HomeMobile model={model} />);

    expect(screen.getByTestId('channel-hub')).toBeTruthy();
  });

  it('does not embed action errors in the mobile page', () => {
    const model = createMockHomeResult({ syncError: 'Network failure syncing changes' });
    render(<HomeMobile model={model} />);
    expect(screen.queryByText('Network failure syncing changes')).toBeNull();
  });
  it('renders RecentlyCompleted when completed items exist and toggles open/close', () => {
    const model = createMockHomeResult({
      recentlyCompleted: [
        {
          id: 'comp-1',
          title: 'Finished Quest',
          thumbnail: '/finished.jpg',
          completedLabel: 'Completed Oct 2026',
          progressPercent: 100,
        },
      ],
    });
    render(<HomeMobile model={model} />);

    // Initially collapsed
    expect(screen.getByText('Completed Cohorts')).toBeTruthy();
    expect(screen.queryByText('Finished Quest')).toBeNull();

    // Expand
    fireEvent.click(screen.getByRole('button', { name: 'Expand completed cohorts' }));
    expect(screen.getByText('Finished Quest')).toBeTruthy();

    // Collapse
    fireEvent.click(screen.getByRole('button', { name: 'Collapse completed cohorts' }));
    expect(screen.queryByText('Finished Quest')).toBeNull();
  });

  it('forwards mutationPending to disable interactive actions during sync', () => {
    const model = createMockHomeResult({ mutationPending: true });
    render(<HomeMobile model={model} />);

    const pauseBtn = screen.getByRole('button', { name: 'Pause Active Systems Quest' }) as HTMLButtonElement;
    expect(pauseBtn.disabled).toBe(true);
  });
});
