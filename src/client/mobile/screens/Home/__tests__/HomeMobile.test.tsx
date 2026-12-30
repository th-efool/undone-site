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
  it('asks what to learn first, before showing how far they have come', () => {
    show([cohort(1), cohort(2)]);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/, Ada$/);
    expect(within(screen.getByRole('region', { name: 'Learn something new' })).getAllByRole('textbox').length).toBeGreaterThan(0);
    const ask = screen.getByRole('region', { name: 'Learn something new' }), far = screen.getByRole('heading', { name: 'How far you’ve come' });
    expect(ask.compareDocumentPosition(far) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelector('a[href*="play?cohort"]')).toBeNull();
  });

  it('shows eight at most and keeps the rest in a sheet', () => {
    show(Array.from({ length: 9 }, (_, index) => cohort(index + 1)));
    expect(screen.queryByText('Cohort 8')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'All 9 cohorts' }));
    const sheet = screen.getByRole('dialog', { name: 'Your cohorts' });
    expect(within(sheet).getByText('Cohort 9')).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
