/** @vitest-environment jsdom */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { doorOf, managePath, type CohortLine, type HomeDoor } from '../../manage';
import { CohortDoor } from '../CohortDoor';
import { mineQuery, useDoor } from '../useDoor';

const line = (id: string, more: Partial<CohortLine> = {}): CohortLine => ({ id, title: `Cohort ${id}`, pictures: [], painted: '', role: 'owner', status: 'live', joined: 9, learning: 3, lessons: 4, waiting: null, waitingTo: null, ...more });
const waits = { waiting: 'Publish your lesson changes', waitingTo: managePath('a', 'lessons') };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('what Home says about the cohorts somebody runs', () => {
  it('names the one thing that waits, and only counts when there are more', () => {
    expect(doorOf({ cohorts: [line('a', waits), line('b')], learning: 7 })).toEqual({ runs: ['a', 'b'], needs: 1, one: { title: 'Cohort a', line: waits.waiting, to: '/cohort/manage/a/lessons' }, learning: 7 });
    expect(doorOf({ cohorts: [line('a', waits), line('b', waits)], learning: 7 })).toMatchObject({ needs: 2, one: null });
  });
  it('leaves archived ones out, and a number that could point at somebody', () => {
    expect(doorOf({ cohorts: [line('a', { status: 'archived' })], learning: 0 })).toMatchObject({ runs: [], needs: 0 });
    expect([4, 5].map((learning) => doorOf({ cohorts: [line('a')], learning }).learning)).toEqual([0, 5]);
  });
});

describe('the line', () => {
  const hrefs = () => screen.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')]);
  it('is quiet when nothing waits, and goes straight in when there is only one', () => {
    render(<CohortDoor door={doorOf({ cohorts: [line('a')], learning: 23 })} />);
    expect(hrefs()).toEqual([['The cohort you run23 people learned this week', '/cohort/manage/a']]);
  });
  it('leads straight to what waits', () => {
    render(<CohortDoor door={doorOf({ cohorts: [line('a', waits), line('b')], learning: 23 })} />);
    expect(hrefs()).toEqual([['Cohorts you run', '/cohort/manage'], [`Cohort a${waits.waiting}`, '/cohort/manage/a/lessons']]);
  });
  it('sends several to the list', () => {
    render(<CohortDoor door={doorOf({ cohorts: [line('a', waits), line('b', waits)], learning: 0 })} />);
    expect(hrefs()).toEqual([['Cohorts you run2 need you', '/cohort/manage']]);
  });
});

describe('when it asks', () => {
  const Line = ({ first }: { first?: HomeDoor | null }) => { const door = useDoor(first); return door ? <CohortDoor door={door} /> : <p>nothing</p>; };
  const show = (first: HomeDoor | null | undefined, client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) => render(<QueryClientProvider client={client}><Line first={first} /></QueryClientProvider>);
  const answer = (cohorts: CohortLine[]) => { const ask = vi.fn(async () => Response.json({ cohorts, learning: 0 })); vi.stubGlobal('fetch', ask); return ask; };
  it('shows nothing and asks nothing for people who run nothing', () => {
    const ask = answer([]);
    show(doorOf({ cohorts: [], learning: 0 })); expect(screen.getByText('nothing')).toBeTruthy(); cleanup();
    show(undefined); expect(screen.getByText('nothing')).toBeTruthy();
    expect(ask).not.toHaveBeenCalled();
  });
  it('trusts what came with the page', () => {
    const ask = answer([]);
    show(doorOf({ cohorts: [line('a', waits)], learning: 0 }));
    expect(screen.getByText(waits.waiting)).toBeTruthy();
    expect(ask).not.toHaveBeenCalled();
  });
  it('asks when the page could not wait', async () => {
    answer([line('a')]);
    show(null);
    expect(await screen.findByText('The cohort you run')).toBeTruthy();
  });
  it('forgets what was dealt with as soon as somebody comes back from managing', async () => {
    answer([line('a')]);
    const client = new QueryClient();
    client.setQueryData(mineQuery.queryKey, { cohorts: [line('a', waits)], learning: 0 });
    show(doorOf({ cohorts: [line('a', waits)], learning: 0 }), client);
    await waitFor(() => expect(screen.queryByText(waits.waiting)).toBeNull());
    expect(screen.getByText('The cohort you run')).toBeTruthy();
  });
});
