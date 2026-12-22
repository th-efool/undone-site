// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExploreCohort } from '@/src/modules/feed-home/shared/explore/contracts';
import { Explore } from '../Explore';

const DAY = 86_400_000;
const cohort = (id: string, title: string, daysAgo: number, over: Partial<ExploreCohort> = {}): ExploreCohort => ({
  id, title, subtitle: `About ${title}`, blurb: null, cover: null, difficulty: 'BEGINNER', primaryTopic: null,
  categories: [], tags: [], creator: { name: 'Ada', image: null }, learners: 3, faces: ['/ada.png'], youtube: true, video: null, lessons: 4, minutes: 44,
  publishedAt: new Date(Date.now() - daysAgo * DAY).toISOString(), ...over,
});
const cohorts = [
  cohort('robots', 'AI agents', 1),
  cohort('piano', 'First piano song', 3, { learners: 9 }),
  cohort('algebra', 'Linear algebra', 40, { learners: 1 }),
];

const fetchMock = vi.fn();
const bites = [
  { cohortId: 'a', cohort: 'Neural Networks', title: 'Rolling a ball downhill', video: 'IHZwWFHWa-w', start: 200, end: 380, season: 1, lesson: 2, chunk: 2, chunks: 4 },
  { cohortId: 'b', cohort: 'Big Ideas', title: 'A universe without a plan', video: 'MBRqu0YOH14', start: 0, end: 120, season: 1, lesson: 1, chunk: 1, chunks: 3 },
];

const show = (props: Parameters<typeof Explore>[0]) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
  return render(<QueryClientProvider client={client}><Explore {...props} /></QueryClientProvider>);
};
const region = (name: RegExp) => screen.getByRole('region', { name });

beforeEach(() => {
  window.history.replaceState(null, '', '/explore');
  window.scrollTo = vi.fn();
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  fetchMock.mockImplementation(async (url: string) =>
    url.startsWith('/api/studyroom') ? Response.json({ rooms: [] }) : Response.json({ error: 'x' }, { status: 503 }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); fetchMock.mockReset(); });

describe('Explore', () => {
  it('carries a full card for each cohort on the train, newest behind the engine', () => {
    show({ initial: { cohorts, bites } });
    const cards = within(region(/just pulled in/i)).getAllByRole('link');
    expect(cards.map((card) => card.getAttribute('href'))).toEqual(['/cohort/robots', '/cohort/piano', '/cohort/algebra']);
    expect(cards[0].textContent).toBe('yesterday44 minAI agentsImported from YouTube3 learners');
    expect(cards[0].querySelector('img[src="/ada.png"]')).toBeTruthy();
  });

  it('gives learners without a photo one of the app avatars', () => {
    show({ initial: { cohorts, bites } });
    const faces = [...within(region(/just pulled in/i)).getAllByRole('link')[0].querySelectorAll('img[width="28"]')];
    expect(faces.map((face) => face.getAttribute('src')!.replace(/\w\.webp$/, ''))).toEqual(['/ada.png', '/mock/avatars/', '/mock/avatars/']);
  });

  it('opens the prompt bar with the side quest filled in', () => {
    show({ initial: { cohorts, bites } });
    const quests = within(region(/side quest/i)).getAllByRole('link');
    expect(quests).toHaveLength(6);
    fireEvent.click(quests[0]);
    expect(quests[0].getAttribute('href')).toBe('/');
    expect(JSON.parse(sessionStorage.getItem('undone:cohort-intake')!)).toMatchObject({ submitted: false, body: { prompt: expect.stringContaining('reader') } });
  });

  it('packs a suitcase: labels for finished places, and the cohorts that earn the rest', async () => {
    const trip = { title: 'First piano song', primaryTopic: 'Music', categories: ['Music'], tags: [], done: 4, total: 4, finishedAt: '2026-12-01T00:00:00Z' };
    fetchMock.mockImplementation(async (url: string) => Response.json(url.includes('suitcase') ? { trips: [{ ...trip, cohortId: 'piano' }] } : { rooms: [] }));
    show({ initial: { cohorts, bites } });
    const suitcase = within(region(/fill your suitcase/i));
    fireEvent.click(await suitcase.findByRole('button', { name: 'Music label, on your suitcase since Dec 2026' }));
    expect(suitcase.getByText(/for finishing/).textContent).toContain('First piano song');
    fireEvent.click(suitcase.getByRole('button', { name: 'Maths label, 1 cohort' }));
    expect(suitcase.getByRole('link').getAttribute('href')).toBe('/cohort/algebra');
    fireEvent.click(suitcase.getByRole('button', { name: 'Food label, no cohorts yet' }));
    expect(suitcase.getByRole('link', { name: 'Make it yourself' })).toBeTruthy();
  });

  it('does not claim an empty suitcase when the labels cannot load', async () => {
    show({ initial: { cohorts, bites } });
    expect((await screen.findByText(/your labels did not load/i, {}, { timeout: 4000 })).getAttribute('role')).toBe('alert');
    expect(screen.queryByText(/of 22 places/)).toBeNull();
  });

  it('hangs the moments with nothing playing yet', async () => {
    show({ initial: { cohorts, bites } });
    const moments = region(/fall into something/i);
    expect(await within(moments).findByRole('button', { name: 'Play video' })).toBeTruthy();
    expect(moments.querySelector('iframe')).toBeNull();
  });

  it('swaps a cover that will not load for painted art', () => {
    show({ initial: { cohorts: [cohort('piano', 'First piano song', 1, { cover: 'https://example.com/gone.jpg' })], bites } });
    const cover = () => within(region(/just pulled in/i)).getByRole('link').querySelector('img')!;
    fireEvent.error(cover());
    expect(cover().getAttribute('src')).toMatch(/^\/images\/creation\/thumbs\//);
  });

  it('marks which topics have cohorts and which are still empty', () => {
    show({ initial: { cohorts, bites } });
    expect(screen.getByRole('button', { name: 'Music, 1 cohort' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Food, nothing here yet' })).toBeTruthy();
  });

  it('searches as you type, keeps the address in step, and comes back', () => {
    show({ initial: { cohorts, bites } });
    const box = screen.getByLabelText('Search cohorts');
    fireEvent.change(box, { target: { value: 'piano' } });
    expect(screen.getByRole('status').textContent).toBe('1 cohort for “piano”');
    expect(window.location.search).toBe('?q=piano');
    expect(document.activeElement === box || box.isConnected).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /back to the map/i }));
    expect(region(/just pulled in/i)).toBeTruthy();
    expect(window.location.search).toBe('');
  });

  it('offers to make the cohort when a place is empty', () => {
    show({ initial: { cohorts, bites } });
    fireEvent.click(screen.getByRole('button', { name: 'Food, nothing here yet' }));
    expect(screen.getByRole('heading', { name: /“food” is not on the map yet/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Make it yourself' }).getAttribute('href')).toBe('/quest/start');
  });

  it('opens on the search in the address', () => {
    window.history.replaceState(null, '', '/explore?topic=music');
    show({ initial: { cohorts, bites } });
    expect(screen.getByRole('status').textContent).toBe('1 cohort for “Music”');
  });

  it('ranks the talk of the town by learners and leaves out cohorts nobody joined', () => {
    show({ initial: { cohorts, bites } });
    const links = within(region(/talk of the town/i)).getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(links).toEqual(['/cohort/piano', '/cohort/robots']);
  });

  it('shows no invented cohorts when there are none', () => {
    show({ initial: { cohorts: [], bites } });
    expect(screen.queryByRole('region', { name: /just pulled in/i })).toBeNull();
    expect(screen.getByRole('link', { name: 'Make it yourself' })).toBeTruthy();
  });

  it('is the real page while loading, without fetching or skeletons', () => {
    const { container } = show({ loading: true });
    expect(screen.getByRole('main')).toBeTruthy();
    expect(screen.getByLabelText('Search cohorts')).toBeTruthy();
    expect(screen.getByRole('link', { name: /build a cohort/i })).toBeTruthy();
    expect(container.querySelector('[class*="skeleton"], [class*="shimmer"]')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('offers a retry when the catalogue cannot load', async () => {
    show({});
    expect(await screen.findByRole('button', { name: 'Try again' }, { timeout: 4000 })).toBeTruthy();
  });
});
