// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { MyCard } from '@/src/modules/social/shared/people';

const mocks = vi.hoisted(() => ({ session: { data: null as unknown, status: 'authenticated' }, signOut: vi.fn(), arrive: vi.fn(), leave: vi.fn() }));
vi.mock('next-auth/react', () => ({ useSession: () => mocks.session, signOut: mocks.signOut }));
vi.mock('next/navigation', () => ({ usePathname: () => '/home' }));
vi.mock('@/src/client/repositories/deviceData', () => ({ arrive: mocks.arrive, leave: mocks.leave }));

import { ProfilePill } from '../../Sidebar/ProfilePill';
import { todayLine } from '../AccountParts';

const card: MyCard = {
  person: { id: 'u1', name: 'Maya', fullName: 'Maya Fernandes', username: 'maya', image: null },
  look: { face: 'bun', outfit: 'coat', company: null, place: 'quay' },
  streak: 12, today: { pieces: 2, minutes: 18, left: 1, done: false },
  week: Array.from({ length: 7 }, (_, index) => ({ day: `2026-12-2${index + 1}`, state: index === 2 ? 'kept' as const : index === 6 ? 'off' as const : 'done' as const })),
};
const show = () => render(<QueryClientProvider client={new QueryClient()}><ProfilePill /></QueryClientProvider>);
const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
const trigger = () => screen.getByRole('button', { name: /your account/i });

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(card)));
  mocks.session = { data: { user: { id: 'u1', name: 'Maya Fernandes', email: 'maya@undone.dev', image: null } }, status: 'authenticated' };
  mocks.leave.mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('the account card', () => {
  it('leads whoever runs a cohort to running it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...card, runs: true })));
    show();
    fireEvent.click(trigger());
    expect((await screen.findByRole('link', { name: 'Cohorts you run' })).getAttribute('href')).toBe('/cohort/manage');
  });
  it('has three clear ways on, and none of the old doubles', async () => {
    show();
    fireEvent.click(trigger());
    expect(await screen.findByText('12 days in a row')).toBeTruthy();
    expect(screen.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([['Your profile', '/u'], ['Settings', '/settings']]);
    expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy();
    expect(screen.queryByText(/find people|family|mcp|undone\.dev/i)).toBeNull();
    expect(screen.getByText('1 more piece and today counts')).toBeTruthy();
    expect(screen.getByText('18 min')).toBeTruthy();
    expect(screen.getByLabelText('Today: not done')).toBeTruthy();
  });

  it('asks for the live part only when somebody reaches for it', async () => {
    show();
    expect(fetch).not.toHaveBeenCalled();
    expect(mocks.arrive).toHaveBeenCalledWith('u1');
    fireEvent.pointerEnter(trigger());
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  });

  it('works by keyboard, and gives the focus back', async () => {
    show();
    trigger().focus();
    fireEvent.click(trigger());
    const profile = await screen.findByRole('link', { name: 'Your profile' });
    await waitFor(() => expect(document.activeElement).toBe(profile));
    press('ArrowUp');
    expect(document.activeElement?.textContent).toBe('Log out');
    press('ArrowDown');
    press('ArrowDown');
    expect(document.activeElement?.textContent).toBe('Settings');
    press('Escape');
    await waitFor(() => expect(document.activeElement).toBe(trigger()));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('puts this device in order before it logs out', async () => {
    let done = () => {};
    mocks.leave.mockReturnValue(new Promise<void>((resolve) => { done = resolve; }));
    show();
    fireEvent.click(trigger());
    fireEvent.click(await screen.findByRole('button', { name: 'Log out' }));
    expect(mocks.leave).toHaveBeenCalledWith('u1');
    expect(mocks.signOut).not.toHaveBeenCalled();
    done();
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalledWith({ callbackUrl: '/' }));
  });

  it('shows a guest no days, and signs them out on the way to an account', async () => {
    mocks.session = { data: { user: { id: 'g', name: 'Guest Explorer', email: 'guest@undone.com' } }, status: 'authenticated' };
    show();
    fireEvent.click(trigger());
    expect(await screen.findByText('Just looking around')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Your profile' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /sign up or log in/i }));
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalledWith({ callbackUrl: '/auth' }));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('never takes somebody for a guest while it is still finding out who they are', async () => {
    const known = mocks.session;
    mocks.session = { data: null, status: 'loading' };
    const client = new QueryClient();
    const page = () => <QueryClientProvider client={client}><ProfilePill /></QueryClientProvider>;
    const { rerender } = render(page());
    fireEvent.click(trigger());
    const profile = await screen.findByRole('link', { name: 'Your profile' });
    expect(screen.queryByText('Just looking around')).toBeNull();
    expect(screen.getByRole('button', { name: 'Log out' }).hasAttribute('disabled')).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(profile));
    mocks.session = known;
    rerender(page());
    expect(await screen.findByText('12 days in a row')).toBeTruthy();
    expect(document.activeElement).toBe(profile);
  });

  it('still gets you to Settings when the live part does not load', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'no' }, { status: 500 })));
    show();
    fireEvent.click(trigger());
    expect(await screen.findByText('Maya Fernandes')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Settings' })).toBeTruthy();
  });
});

describe('what today still needs', () => {
  it('says it in few words', () => {
    expect(todayLine({ pieces: 0, minutes: 0, left: 3, done: false })).toBe('3 pieces and today counts');
    expect(todayLine({ pieces: 0, minutes: 0, left: 1, done: false })).toBe('1 piece and today counts');
    expect(todayLine({ pieces: 4, minutes: 20, left: 0, done: true })).toBe('Today counts');
  });
});
