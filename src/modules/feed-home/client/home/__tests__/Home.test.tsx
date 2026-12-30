/** @vitest-environment jsdom */
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/src/client/mobile/testing/pointerEvents';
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
};
const show = (props: React.ComponentProps<typeof Home>) => render(
  <QueryClientProvider client={new QueryClient()}><Home continueLater={[]} recentlyCompleted={[]} progress={progress} userName="Ada Lovelace" {...props} /></QueryClientProvider>,
);
const learned = (pieces: number, title = 'Hills') => ({ pieces, week: pieces, seconds: pieces * 60, inSeason: { done: pieces / 8, number: 2 }, recent: pieces ? [{ title, lesson: 'Basics', at: '2026-12-20T00:00:00Z' }] : [] });
const towers = () => screen.queryAllByRole('link').filter((link) => link.getAttribute('href')?.startsWith('/cohort/c') || link.getAttribute('href')?.startsWith('/cohort/d')).map((link) => link.title).filter(Boolean);
const tower = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}\.`) });

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL | Request) => String(url).includes('/api/social/me') ? new Response(null, { status: 404 }) : Response.json({ rooms: [], prefs: {} })));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Home', () => {
  it('leads people who run a cohort to it, from the line and from its settings', () => {
    show({ activeCohorts: [cohort(1), cohort(2)], door: { runs: ['c1'], needs: 0, one: null, learning: 0 } });
    expect(screen.getByRole('link', { name: 'The cohort you run' }).getAttribute('href')).toBe('/cohort/manage/c1');
    fireEvent.click(screen.getByRole('button', { name: 'Settings for Cohort 1' }));
    expect(screen.getByRole('link', { name: 'Manage' }).getAttribute('href')).toBe('/cohort/manage/c1');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Settings for Cohort 2' }));
    expect(screen.queryByRole('link', { name: 'Manage' })).toBeNull();
  });
  it('says nothing about running cohorts to anybody else', () => {
    show({ activeCohorts: [cohort(1)], door: { runs: [], needs: 0, one: null, learning: 0 } });
    expect(screen.queryByRole('link', { name: /you run/ })).toBeNull();
  });

  it('shows what they built this week and how far they are through the season', () => {
    show({ activeCohorts: [cohort(1, { learned: learned(6, 'Rolling downhill'), lessonsDone: 2, lessonsTotal: 1000 }), cohort(2)] });
    expect(tower('Cohort 1').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Rolling downhill')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Cohort 1/ }).textContent).toBe('75%Cohort 1Season 2');
    expect(screen.queryByText(/1000|MIT|lessons/)).toBeNull();
    fireEvent.click(tower('Cohort 2'));
    expect(tower('Cohort 2').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Your first block goes here')).toBeTruthy();
  });

  it('puts the latest first and what is not started last', () => {
    show({
      activeCohorts: [cohort(1), cohort(2, { lastLearnedAt: '2026-12-01T00:00:00Z', learned: learned(1) }), cohort(3, { lastLearnedAt: '2026-12-20T00:00:00Z', learned: learned(2) })],
      continueLater: [{ ...paused(4), learned: learned(3) }],
      recentlyCompleted: [{ id: 'd1', title: 'Done 1', thumbnail: '/x.webp', completedLabel: 'Completed', progressPercent: 100 }],
    });
    expect(towers()).toEqual(['Cohort 3', 'Cohort 2', 'Paused 4', 'Done 1', 'Cohort 1']);
  });

  it('keeps the rest one click away, with a search', () => {
    show({ activeCohorts: Array.from({ length: 12 }, (_, i) => cohort(i + 1)) });
    expect(towers()).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'All 12 cohorts' }));
    const list = within(screen.getByRole('dialog', { name: 'Your cohorts' }));
    expect(list.getAllByRole('link')).toHaveLength(12);
    fireEvent.change(list.getByLabelText('Search your cohorts'), { target: { value: 'cohort 12' } });
    expect(list.getAllByRole('link')).toHaveLength(1);
    fireEvent.change(list.getByLabelText('Search your cohorts'), { target: { value: 'zzz' } });
    expect(list.getByText('No cohort by that name.')).toBeTruthy();
  });

  it('goes on with a paused cohort', async () => {
    show({ activeCohorts: [cohort(1)], continueLater: [paused(2)] });
    fireEvent.click(screen.getByRole('button', { name: 'Go on with Paused 2' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Go on with Paused 2' })).toBeNull());
    expect(towers()).toHaveLength(2);
  });

  it('says so when going on did not save', async () => {
    show({ activeCohorts: [cohort(1)], continueLater: [paused(2)] });
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 403 }));
    fireEvent.click(screen.getByRole('button', { name: 'Go on with Paused 2' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('did not save'));
  });

  it('leads to Explore when there is no cohort', () => {
    show({ activeCohorts: [], progress: { ...progress, lessons: 0, pieces: 0, hill: [] } });
    expect(screen.getByRole('link', { name: 'Discover cohorts' }).getAttribute('href')).toBe('/explore');
  });

  it('reaches the account and logs out', async () => {
    show({ activeCohorts: [cohort(1)] });
    fireEvent.click(screen.getByRole('button', { name: 'Your account' }));
    const dialog = screen.getByRole('dialog', { name: 'Ada Lovelace' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledWith({ callbackUrl: '/' }));
  });
});
