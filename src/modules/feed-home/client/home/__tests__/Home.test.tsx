/** @vitest-environment jsdom */
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Home } from '../Home';
import type { ActiveCohort, HomeProgress, PausedCohort } from '../models';

vi.mock('next/image', () => ({ default: () => <span /> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
const auth = vi.hoisted(() => ({
  signOut: vi.fn(),
  useSession: () => ({ data: { user: { id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com' } }, status: 'authenticated' }),
}));
vi.mock('next-auth/react', () => auth);

const cohort = (index: number, extra: Partial<ActiveCohort> = {}): ActiveCohort => ({
  id: `c${index}`, cohortId: `c${index}`, rank: index, title: `Cohort ${index}`, provider: index % 2 ? 'MIT' : 'Undone',
  thumbnail: '/x.webp', minutesToday: 0, dailyGoalMinutes: 20, progressPercent: 0, schedule: { days: ['Mon'], label: 'Mon' }, ...extra,
});
const paused = (index: number): PausedCohort => ({ ...cohort(index), title: `Paused ${index}`, resumeLabel: 'Paused' });
const progress: HomeProgress = {
  seconds: 0, days: 0, lessons: 1, pieces: 1, startedAt: null, lastLearnedAt: null, now: '2026-12-10T10:00:00Z', hill: [1],
  journeys: ['c1', 'c2'].map((id) => ({
    id, title: `Journey ${id}`, thumbnail: '/x.webp', moreSeasons: 2,
    seasons: [{ label: 'Season 1', title: 'Basics', done: 1, total: 2, state: 'open' as const, lessons: [{ title: 'Hills', done: true }, { title: 'Trees', done: false }] }],
  })),
};
const show = (props: React.ComponentProps<typeof Home>) => render(
  <QueryClientProvider client={new QueryClient()}><Home continueLater={[]} recentlyCompleted={[]} progress={progress} userName="Ada Lovelace" {...props} /></QueryClientProvider>,
);
const cards = () => screen.queryAllByRole('link', { name: /^Open (Cohort|Paused|Done)/ }).map((link) => link.getAttribute('aria-label'));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ rooms: [], prefs: {} })));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Home', () => {
  it('shows one row of six cohorts and keeps the rest behind Show all', () => {
    show({ activeCohorts: Array.from({ length: 8 }, (_, i) => cohort(i + 1)), continueLater: [paused(9), paused(10)] });
    expect(cards()).toHaveLength(6);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 10' }));
    expect(cards()).toHaveLength(10);
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
    expect(cards()).toHaveLength(6);
  });

  it('orders by most recently learned, then not started, then paused', () => {
    show({
      activeCohorts: [cohort(1), cohort(2, { lastLearnedAt: '2026-12-01T00:00:00Z' }), cohort(3, { lastLearnedAt: '2026-12-20T00:00:00Z' })],
      continueLater: [paused(4)],
    });
    expect(cards()).toEqual(['Open Cohort 3', 'Open Cohort 2', 'Open Cohort 1', 'Open Paused 4']);
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Search your cohorts' })).toBeNull();
  });

  it('keeps a cohort in its place when it is paused, and takes it out of the progress section', async () => {
    show({ activeCohorts: [cohort(1), cohort(2), cohort(3)] });
    expect(screen.getByRole('link', { name: 'Continue Journey c1' }).getAttribute('href')).toBe('/play?cohort=c1');
    fireEvent.click(screen.getByRole('button', { name: 'Pause Cohort 1' }));
    expect(await screen.findByRole('button', { name: 'Resume Cohort 1' })).toBeTruthy();
    expect(cards()).toEqual(['Open Cohort 1', 'Open Cohort 2', 'Open Cohort 3']);
    expect(screen.queryByRole('link', { name: 'Continue Journey c1' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Continue Journey c2' })).toBeTruthy();
  });

  it('searches every cohort, including the ones not on show', () => {
    show({ activeCohorts: Array.from({ length: 8 }, (_, i) => cohort(i + 1)), continueLater: [paused(9)] });
    fireEvent.click(screen.getByRole('button', { name: 'Search your cohorts' }));
    fireEvent.change(screen.getByLabelText('Search cohorts'), { target: { value: 'paused 9' } });
    expect(cards()).toEqual(['Open Paused 9']);
    fireEvent.change(screen.getByLabelText('Search cohorts'), { target: { value: 'zzz' } });
    expect(screen.getByText('No matching cohorts found.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close search' }));
    expect(cards()).toHaveLength(6);
  });

  it('keeps finished cohorts in their own tab', () => {
    show({ activeCohorts: [cohort(1)], recentlyCompleted: [{ id: 'd1', title: 'Done 1', thumbnail: '/x.webp', completedLabel: 'Completed', progressPercent: 100 }] });
    expect(cards()).toEqual(['Open Cohort 1']);
    fireEvent.click(screen.getByRole('button', { name: 'Finished' }));
    expect(cards()).toEqual(['Open Done 1']);
  });

  it('offers ideas that fill the prompt when there are no cohorts', () => {
    show({ activeCohorts: [], progress: { ...progress, lessons: 0, pieces: 0, hill: [], journeys: [] } });
    expect(screen.queryByText('How far you’ve come')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cooking basics' }));
    expect((screen.getByLabelText('What do you want to learn about?') as HTMLTextAreaElement).value).toMatch(/home cooking/);
  });

  it('reaches the account and logs out', async () => {
    show({ activeCohorts: [cohort(1)] });
    fireEvent.click(screen.getByRole('button', { name: 'Your account' }));
    const dialog = screen.getByRole('dialog', { name: 'Ada Lovelace' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledWith({ callbackUrl: '/' }));
  });
});
