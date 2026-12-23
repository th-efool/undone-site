// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render as testingRender, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { ToastProvider } from '@/src/client/components/global/Toast/ToastProvider';
const render = (ui: React.ReactElement, options?: Parameters<typeof testingRender>[1]) =>
  testingRender(ui, { wrapper: ToastProvider, ...options });
const { push, refresh } = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));
import { JoinCohortButton } from '../JoinCohortButton';
afterEach(() => { cleanup(); vi.unstubAllGlobals(); push.mockReset(); refresh.mockReset(); });
describe('cohort join recovery', () => {
  it('preserves the cohort return path when sign-in is required', () => {
    render(<JoinCohortButton cohortId="cohort-a" isLoggedIn={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Join Cohort' }));
    expect(push).toHaveBeenCalledWith('/auth?returnTo=%2Fcohort%2Fcohort-a');
  });
  it.each([403, 404, 503])('shows an actionable error for HTTP %s', async status => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status })));
    render(<JoinCohortButton cohortId="cohort-a" isLoggedIn />);
    fireEvent.click(screen.getByRole('button', { name: 'Join Cohort' }));
    expect(await screen.findByRole('alert')).toBeTruthy(); expect(refresh).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Join Cohort' }) as HTMLButtonElement).disabled).toBe(false);
  });
  it('bounds duplicate clicks and shows who is in there, then refreshes membership', async () => {
    let complete!: (response: Response) => void;
    const fetcher = vi.fn(() => new Promise<Response>(resolve => { complete = resolve; })); vi.stubGlobal('fetch', fetcher);
    render(<JoinCohortButton cohortId="cohort-a" isLoggedIn />);
    const button = screen.getByRole('button', { name: 'Join Cohort' }); fireEvent.click(button); fireEvent.click(button);
    expect(fetcher).toHaveBeenCalledOnce(); expect(fetcher.mock.calls[0]).toEqual(['/api/cohort/cohort-a/join', expect.objectContaining({ method: 'POST', credentials: 'include', signal: expect.any(AbortSignal) })]);
    complete(Response.json({ enrolled: true, chatEnabled: true, others: 4, friends: [{ id: 'm', name: 'Maya', image: null, member: true }] }));
    expect(await screen.findByText('Maya is in here too.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Say hi in the group chat' }).getAttribute('href')).toBe('/message?community=cohort-a');
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  });
  it('joins with an invite link and comes back to it after signing in', async () => {
    const fetcher = vi.fn(async () => Response.json({ others: 0, friends: [] })); vi.stubGlobal('fetch', fetcher);
    const { rerender } = render(<JoinCohortButton cohortId="cohort-a" inviteCode="abc" isLoggedIn={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Join Cohort' }));
    expect(push).toHaveBeenCalledWith('/auth?returnTo=%2Finvite%2Fabc');
    rerender(<JoinCohortButton cohortId="cohort-a" inviteCode="abc" isLoggedIn />);
    fireEvent.click(screen.getByRole('button', { name: 'Join Cohort' }));
    expect(await screen.findByText(/first one here/)).toBeTruthy();
    expect(JSON.parse((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({ inviteCode: 'abc' });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(push).toHaveBeenLastCalledWith('/cohort/cohort-a/overview');
  });
  it('explains uncertain membership after a connection failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    render(<JoinCohortButton cohortId="cohort-a" isLoggedIn />); fireEvent.click(screen.getByRole('button', { name: 'Join Cohort' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Could not confirm membership. Check the cohort before retrying.');
  });
  it('immediately transitions to Joining state with disabled styling upon clicking', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    render(<JoinCohortButton cohortId="cohort-a" isLoggedIn />);
    const button = screen.getByRole('button', { name: 'Join Cohort' });
    fireEvent.click(button);
    const joiningButton = screen.getByRole('button', { name: 'Joining...' }) as HTMLButtonElement;
    expect(joiningButton).toBeTruthy();
    expect(joiningButton.disabled).toBe(true);
  });
});
