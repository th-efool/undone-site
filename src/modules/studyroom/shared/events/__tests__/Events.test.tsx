/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Events, OpenNow } from '..';
import type { CohortEvent } from '../contracts';
import { dateValue, dayText, hoursFor } from '../times';

vi.mock('next/image', () => ({ default: () => <span /> }));
const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('@/src/client/hooks/useToast', () => ({ useToast: () => toast }));

/** Two in the afternoon, wherever this runs. */
const NOW = new Date(2026, 11, 26, 14, 20).getTime();
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();
const person = (name: string) => ({ id: name.toLowerCase(), name, username: null, image: null });
const event = (id: string, start: number, over: Partial<CohortEvent> = {}): CohortEvent => ({
  id, title: null, host: person('Maya'), startsAt: at(start), endsAt: at(start + 50), live: start <= 0, going: { count: 1, faces: [person('Maya')] }, iAmGoing: false, mine: false, mayRemove: false, path: `/studyroom/${id}`, ...over,
});
const calls: { url: string; method: string; body: unknown }[] = [];
let refuse: string | null;
const show = (node: React.ReactNode, events: CohortEvent[], guest = false) => {
  vi.stubGlobal('fetch', vi.fn(async (url: string, { method = 'GET', body }: RequestInit = {}) => {
    if (method === 'GET') return Response.json({ events, guest });
    calls.push({ url, method, body: body && JSON.parse(body as string) });
    return refuse ? Response.json({ error: refuse }, { status: 409 }) : method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({});
  }));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);
};
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: NOW }); calls.length = 0; refuse = null; toast.error.mockReset(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('hours to offer', () => {
  const hours = (now: number, date = dateValue(now), events: CohortEvent[] = []) => hoursFor(date, now, events).map((day) => day.getHours());
  it('are the next free ones today, and the evening on other days', () => {
    expect(hours(NOW)).toEqual([15, 16, 17]);
    expect(hours(NOW, dateValue(NOW, 1))).toEqual([19, 20, 21]);
    expect(hours(NOW, undefined, [event('a', 40)])).toEqual([16, 17, 18]);
    expect(hours(new Date(2026, 11, 26, 20, 55).getTime())).toEqual([22]);
    expect(hours(new Date(2026, 11, 26, 23, 0).getTime())).toEqual([]);
  });
  it('names days', () => {
    expect([dayText(at(5), NOW), dayText(at(1440), NOW)]).toEqual(['Today', 'Tomorrow']);
    expect(dayText(at(3 * 1440), NOW)).toMatch(/29/);
  });
});

describe('Events', () => {
  it('lists what runs and what comes, and lets me say I will be there', async () => {
    show(<Events cohortId="os" guest={false} />, [event('a', -18, { title: 'Bring your chapter 3 questions' }), event('b', 5), event('c', 100), event('d', 1440, { iAmGoing: true })]);
    const row = (name: string) => screen.findByText(name).then((node) => within(node.closest('li')!));
    const now = await row('Bring your chapter 3 questions');
    expect(now.getByText('32 min left')).toBeTruthy();
    expect(now.getByText('with Maya')).toBeTruthy();
    expect(now.getByRole('link', { name: 'Join' }).getAttribute('href')).toBe('/studyroom/a');
    expect(screen.getAllByRole('link', { name: 'Join' })).toHaveLength(2);
    expect(screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent)).toEqual(['Today', 'Tomorrow', 'Study together']);
    expect(screen.getByRole('button', { name: 'Going' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'I’ll be there' }));
    await waitFor(() => expect(calls).toEqual([{ url: '/api/cohort/os/events/c', method: 'PUT', body: { going: true } }]));
  });

  it('takes it back and says why when the server refuses', async () => {
    show(<Events cohortId="os" guest={false} />, [event('c', 100)]);
    refuse = 'This one isn’t here any more.';
    fireEvent.click(await screen.findByRole('button', { name: 'I’ll be there' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(refuse));
    expect(await screen.findByRole('button', { name: 'I’ll be there' })).toBeTruthy();
  });

  it('posts the next free hour unless I pick another, and keeps my words when it fails', async () => {
    show(<Events cohortId="os" guest={false} />, []);
    expect(await screen.findByText('Nothing planned yet')).toBeTruthy();
    const words = screen.getByLabelText('What’s the plan?') as HTMLInputElement;
    fireEvent.change(words, { target: { value: ' pyqs ' } });
    refuse = 'You already have one at that time.';
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect((await screen.findByRole('alert')).textContent).toBe(refuse);
    expect(words.value).toBe(' pyqs ');
    refuse = null;
    fireEvent.click(screen.getByRole('button', { name: 'Tomorrow' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Time' })).getAllByRole('button')[1]);
    fireEvent.click(screen.getByRole('button', { name: '90 min' }));
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(words.value).toBe(''));
    expect(calls.map(({ body }) => body)).toEqual([
      { startsAt: new Date(2026, 11, 26, 15).toISOString(), minutes: 50, title: 'pyqs' }, { startsAt: new Date(2026, 11, 27, 20).toISOString(), minutes: 90, title: 'pyqs' },
    ]);
  });

  it('takes any day and time, but none that has passed', async () => {
    show(<Events cohortId="os" guest={false} />, []);
    fireEvent.click(await screen.findByRole('button', { name: 'Other' }));
    fireEvent.change(screen.getByLabelText('Time', { selector: 'input' }), { target: { value: '09:15' } });
    const post = screen.getByRole('button', { name: 'Post' }) as HTMLButtonElement;
    expect(post.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Pick a day' }));
    fireEvent.change(screen.getByLabelText('Day', { selector: 'input' }), { target: { value: '2026-12-30' } });
    expect(post.disabled).toBe(false);
    fireEvent.click(post);
    await waitFor(() => expect(calls).toMatchObject([{ body: { startsAt: new Date(2026, 11, 30, 9, 15).toISOString(), minutes: 50 } }]));
  });

  it('asks before calling one off', async () => {
    show(<Events cohortId="os" guest={false} />, [event('c', 100, { mine: true, mayRemove: true })]);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Study with Maya' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(calls).toMatchObject([{ url: '/api/cohort/os/events/c', method: 'DELETE' }]));
  });

  it('only shows the list to the shared account', async () => {
    show(<><Events cohortId="os" guest /><OpenNow cohortId="os" /></>, [event('a', -5), event('c', 100)], true);
    expect(await screen.findAllByText('Study with Maya')).toHaveLength(2);
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.queryAllByRole('link')).toEqual([]);
  });
});

describe('OpenNow', () => {
  it('shows what runs', async () => {
    show(<OpenNow cohortId="os" />, [event('b', 5), event('a', -18)]);
    expect(await screen.findByText('Study with Maya, 32 minutes left')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Join the room' }).getAttribute('href')).toBe('/studyroom/a');
  });
  it('is not there when nothing does', async () => {
    show(<OpenNow cohortId="os" />, [event('b', 5)]);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByText('Open now')).toBeNull();
  });
});
