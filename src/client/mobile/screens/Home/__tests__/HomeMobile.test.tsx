/** @vitest-environment jsdom */
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Home } from '@/src/modules/feed-home/client/home';
import type { ActiveCohort } from '@/src/modules/feed-home/client/home/models';

vi.mock('next/image', () => ({ default: () => <span /> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('next-auth/react', () => ({ signOut: vi.fn(), useSession: () => ({ data: { user: { id: 'u1', name: 'Ada Lovelace' } }, status: 'authenticated' }) }));

const cohort = (index: number, extra: Partial<ActiveCohort> = {}): ActiveCohort => ({
  id: `c${index}`, cohortId: `c${index}`, rank: index, title: `Cohort ${index}`, provider: 'MIT', thumbnail: '/x.webp',
  minutesToday: 0, dailyGoalMinutes: 20, progressPercent: 0, schedule: { days: ['Mon'], label: 'Mon' }, ...extra,
});
const show = (activeCohorts: ActiveCohort[]) => render(
  <QueryClientProvider client={new QueryClient()}><Home activeCohorts={activeCohorts} continueLater={[]} recentlyCompleted={[]} userName="Ada Lovelace" /></QueryClientProvider>,
);

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('innerWidth', 390);
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL | Request) => String(url).includes('/api/social/me') ? new Response(null, { status: 404 }) : Response.json({ rooms: [], prefs: {} })));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Home on a phone', () => {
  it('asks what to learn first, and never puts followed cohorts on the page', () => {
    show([cohort(1), cohort(2)]);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/, Ada$/);
    expect(within(screen.getByRole('region', { name: 'Learn something new' })).getAllByRole('textbox').length).toBeGreaterThan(0);
    expect(screen.queryByText('Cohort 1')).toBeNull();
    expect(document.querySelector('a[href*="play?cohort"]')).toBeNull();
  });

  it('keeps the long list in a sheet', () => {
    show([cohort(1), cohort(2)]);
    expect(screen.queryByRole('heading', { name: 'Your cohorts' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'All cohorts' }));
    const sheet = screen.getByRole('dialog', { name: 'All cohorts' });
    expect(within(sheet).getByRole('link', { name: 'Open Cohort 2' })).toBeDefined();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
