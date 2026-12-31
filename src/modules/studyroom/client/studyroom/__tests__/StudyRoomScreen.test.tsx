/** @vitest-environment jsdom */
import React from 'react';
import { screen, within, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import StudyRoomScreen from '../StudyRoomScreen';
import { nextStart, roundsOf } from '../components/Rounds';
import { OPEN_ROOMS } from '../../../shared/studyroom/openRooms';
import type { StudyRoomCardDTO } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { renderWithClient as render } from './withClient';

const push = vi.hoisted(() => vi.fn());
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'me', name: 'Lena Okafor' } } }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push,
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => '/studyroom',
  useSearchParams: () => new URLSearchParams(),
}));

const mockRooms: StudyRoomCardDTO[] = [
  {
    id: 'room-1',
    slug: 'library',
    title: 'Library',
    description: 'Quiet sanctuary with gentle rustling pages',
    thumbnail: '/images/studyrooms/scenes/library.webp',
    visualPresetId: 'lake-lodge',
    status: 'OPEN',
    listing: 'LISTED',
    scopeKind: 'STANDALONE',
    cohortId: null,
    cohortTitle: null,
    owner: { id: 'u1', name: 'Alice', username: 'alice', image: null },
    onlineCount: 4,
    capacity: 25,
    tags: ['quiet', 'books'],
    language: 'en',
    createdAt: '2026-10-20T00:00:00.000Z',
    updatedAt: '2026-10-20T00:00:00.000Z',
  },
  {
    id: 'room-2',
    slug: 'fireplace',
    title: 'Fireplace',
    description: 'Warm hearth and crackling embers',
    thumbnail: '/images/studyrooms/scenes/fireplace.webp',
    visualPresetId: 'cozy-fireplace',
    status: 'OPEN',
    listing: 'LISTED',
    scopeKind: 'STANDALONE',
    cohortId: null,
    cohortTitle: null,
    owner: { id: 'u2', name: 'Bob', username: 'bob', image: null },
    onlineCount: 2,
    capacity: 20,
    tags: ['warm', 'night'],
    language: 'en',
    createdAt: '2026-10-20T01:00:00.000Z',
    updatedAt: '2026-10-20T01:00:00.000Z',
  },
];

const page = (rooms: StudyRoomCardDTO[]) => Response.json({ rooms, nextCursor: null });

describe('StudyRoomScreen', () => {
  const asked: string[] = [];
  let lists: () => Response | Promise<Response>;

  beforeEach(() => {
    vi.clearAllMocks();
    asked.length = 0;
    lists = () => page(mockRooms);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      asked.push(url);
      if (url === '/api/studyroom/open') return Response.json({ rooms: [{ slug: 'harbour', here: 3, faces: [{ id: 'a', name: 'Arjun', image: null }] }] });
      if (url.includes('tab=my-rooms')) return page([]);
      if (url === '/api/studyroom/rooms') return Response.json({ slug: 'lenas-room' });
      return lists();
    }));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('always has rooms to walk into, with their round and who is in', async () => {
    lists = () => page([]);
    render(<StudyRoomScreen />);
    const doors = within(screen.getByRole('region', { name: 'Always open' })).getAllByRole('link');
    expect(doors).toHaveLength(5);
    expect(doors[0].getAttribute('href')).toBe('/studyroom/lake-lodge');
    expect(doors[0].textContent).toMatch(/Lake Lodge(Break in|Starts again in) \d+ min/);
    await waitFor(() => expect(screen.getByTestId('open-room-harbour').textContent).toContain('3 here'));
    expect(screen.getByText('Nobody has a room open right now.')).toBeTruthy();
  });

  it('starts my own room in one press, without a form', async () => {
    render(<StudyRoomScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Start your own room' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/studyroom/lenas-room'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lists the rooms people opened and who runs them', async () => {
    render(<StudyRoomScreen />);
    const card = await screen.findByTestId('room-card-library');
    expect(within(card).getByRole('link', { name: 'Library' }).getAttribute('href')).toBe('/studyroom/library');
    expect(within(card).getByText('4 of 25 here')).toBeTruthy();
    expect(within(card).getByText('Alice')).toBeTruthy();
  });

  it('puts rooms with people in them first and marks a full one', async () => {
    lists = () => page([{ ...mockRooms[0], onlineCount: 0 }, { ...mockRooms[1], onlineCount: 20 }]);
    render(<StudyRoomScreen />);
    const cards = await screen.findAllByTestId(/^room-card-/);
    expect(cards.map((card) => card.dataset.testid)).toEqual(['room-card-fireplace', 'room-card-library']);
    expect(within(cards[0]).getByText('Full')).toBeTruthy();
  });

  it('opens a cohort room from the cohort tab, where it needs a cohort picked', async () => {
    render(<StudyRoomScreen />);
    fireEvent.click(screen.getByRole('tab', { name: 'My cohorts' }));
    await waitFor(() => expect(asked.some((url) => url.includes('tab=cohorts'))).toBe(true));
    fireEvent.click(screen.getByTestId('create-room-btn'));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('says when the list fails, keeps the open rooms, and tries again', async () => {
    lists = () => { throw new Error('Network error'); };
    render(<StudyRoomScreen />);
    expect(await screen.findByText('Network error')).toBeTruthy();
    expect(screen.getByTestId('open-room-lake-lodge')).toBeTruthy();
    lists = () => page(mockRooms);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('room-card-library')).toBeTruthy();
  });

  it('keeps the card when its picture fails', async () => {
    render(<StudyRoomScreen />);
    const card = await screen.findByTestId('room-card-library');
    fireEvent.error(card.querySelector('img')!);
    expect(card.querySelector('img')).toBeNull();
    expect(within(card).getByRole('link', { name: 'Library' })).toBeTruthy();
  });

  it('filters always-open rooms by rhythm and supports timeline look-ahead controls', async () => {
    render(<StudyRoomScreen />);
    expect(within(screen.getByRole('region', { name: 'Always open' })).getAllByRole('link')).toHaveLength(5);

    fireEvent.click(screen.getByRole('button', { name: '25 min' }));
    const shortDoors = within(screen.getByRole('region', { name: 'Always open' })).getAllByRole('link');
    expect(shortDoors).toHaveLength(2);
    expect(shortDoors.map((el) => el.getAttribute('href'))).toEqual(['/studyroom/harbour', '/studyroom/rainy-town']);

    fireEvent.click(screen.getByRole('button', { name: 'Look ahead 30 minutes' }));
    expect(screen.getByRole('button', { name: 'Return timeline to now' }).textContent).toContain('+30 min ·');

    fireEvent.click(screen.getByRole('button', { name: 'Return timeline to now' }));
    expect(screen.getByRole('button', { name: 'Return timeline to now' }).textContent).toContain('Now');
  });

  it('supports / to open search, Clear filters on empty results, and ArrowRight tab navigation', async () => {
    render(<StudyRoomScreen />);
    await screen.findByTestId('room-card-library');

    fireEvent.keyDown(window, { key: '/' });
    const input = screen.getByRole('searchbox', { name: 'Search study rooms' });
    expect(input).toBeTruthy();

    lists = () => page([]);
    fireEvent.change(input, { target: { value: 'zzzz' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Clear filters' }));
    expect((input as HTMLInputElement).value).toBe('');

    const firstTab = screen.getByRole('tab', { name: 'People’s rooms' });
    fireEvent.keyDown(firstTab, { key: 'ArrowRight' });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'My rooms' }).getAttribute('aria-selected')).toBe('true'));
  });
});

describe('the rounds of the always-open rooms', () => {
  const now = Date.UTC(2026, 11, 30, 10, 10);
  it('leave a break between two of them', () => {
    const rounds = roundsOf(OPEN_ROOMS[1], now);
    expect(rounds.length).toBeGreaterThan(5);
    rounds.slice(1).forEach((round, index) => expect(round.startedAt - rounds[index].endsAt).toBe(OPEN_ROOMS[1].breakMinutes * 60_000));
  });
  it('say which room starts afresh first', () => {
    const { room, at } = nextStart(now);
    expect(at).toBeGreaterThan(now);
    for (const other of OPEN_ROOMS) expect(roundsOf(other, now).find(({ startedAt }) => startedAt > now)!.startedAt).toBeGreaterThanOrEqual(at);
    expect(OPEN_ROOMS).toContain(room);
  });
});
