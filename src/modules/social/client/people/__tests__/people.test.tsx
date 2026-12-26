// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render as draw, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/src/client/components/global/Toast/ToastProvider';
import type { PersonProfile, PersonRow, Tie } from '@/src/modules/social/shared/people';
import { FollowButton } from '@/src/modules/social/shared/people-ui/FollowButton';
import { useNews } from '@/src/modules/social/shared/today/useNews';
import { tieAfter } from '@/src/modules/social/shared/people-ui/ties';
import { moved, turned, WHOLE } from '../crop';
import { groupsOf } from '../PeoplePage';
import { ProfilePage } from '../ProfilePage';
import { UsernameSheet } from '../WordsSheets';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

const answers = vi.fn<(url: string, body: unknown) => { status?: number; body: unknown }>();
beforeEach(() => {
  answers.mockReset();
  global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const { status = 200, body } = answers(String(url), typeof init?.body === 'string' ? JSON.parse(init.body) : undefined);
    return { ok: status < 400, status, json: async () => body };
  }) as unknown as typeof fetch;
});
afterEach(cleanup);
const render = (ui: React.ReactElement) => draw(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ToastProvider>{ui}</ToastProvider></QueryClientProvider>);

it('says news once, and calls it read only then', async () => {
  answers.mockReturnValue({ body: {} });
  const news = [{ id: 'n1', title: 'You and Sam are friends now', body: 'Say hello', href: '/social?to=sam' }];
  function Page({ at }: { at: number }) { useNews(news, at); return null; }
  const { rerender } = render(<Page at={1} />);
  expect(await screen.findByText('You and Sam are friends now. Say hello')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Look' })).toBeTruthy();
  expect(answers).toHaveBeenCalledWith('/api/social', { action: 'read', ids: ['n1'] });
  // The same news with the next answer is only marked again.
  rerender(<QueryClientProvider client={new QueryClient()}><ToastProvider><Page at={2} /></ToastProvider></QueryClientProvider>);
  await waitFor(() => expect(answers.mock.calls.length).toBeGreaterThan(1));
  expect(screen.getAllByText('You and Sam are friends now. Say hello')).toHaveLength(1);
});

const sam = { id: 'sam', name: 'Sam', username: 'sam', image: null, fullName: 'Sam Osei' };
const state = (tie: Tie, followsMe = tie === 'friends' || tie === 'follower', asksMe = false) => ({ tie, followsMe, asksMe });
const button = () => screen.getAllByRole('button').find((one) => one.getAttribute('aria-label')?.includes('Sam'))!;

describe('the follow button', () => {
  it.each([['none', 'Follow'], ['asked', 'Requested'], ['follower', 'Follow back'], ['following', 'Following'], ['friends', 'Friends'], ['blocked', 'Unblock']] as const)('%s says %s', (tie, label) => {
    render(<FollowButton person={sam} state={state(tie)} />);
    expect(button().textContent).toBe(label);
  });

  it('changes before the server has answered, and tells whoever listens afterwards', async () => {
    answers.mockReturnValue({ body: state('asked') });
    const onChange = vi.fn();
    render(<FollowButton person={sam} state={state('none')} onChange={onChange} />);
    fireEvent.click(button());
    expect(button().textContent).toBe('Requested');
    expect(onChange).not.toHaveBeenCalled();
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(state('asked')));
    expect(answers).toHaveBeenCalledWith('/api/people/act', { action: 'follow', userId: 'sam' });
  });

  it('takes the server’s word when they turn out to be open', async () => {
    answers.mockReturnValue({ body: state('following') });
    render(<FollowButton person={sam} state={state('none')} />);
    fireEvent.click(button());
    await waitFor(() => expect(button().textContent).toBe('Following'));
  });

  it('goes back and says why when it did not work', async () => {
    answers.mockReturnValue({ status: 429, body: { error: 'Give it a little while, then try again.' } });
    render(<FollowButton person={sam} state={state('follower')} />);
    fireEvent.click(button());
    expect(button().textContent).toBe('Requested');
    await screen.findByText('Give it a little while, then try again.');
    expect(button().textContent).toBe('Follow back');
  });

  it('asks before it undoes a friendship', async () => {
    answers.mockReturnValue({ body: state('follower') });
    render(<FollowButton person={sam} state={state('friends')} />);
    fireEvent.click(button());
    expect(answers).not.toHaveBeenCalled();
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Stop following', 'Remove friend']);
    fireEvent.click(screen.getByText('Stop following'));
    await waitFor(() => expect(button().textContent).toBe('Follow back'));
  });

  it('knows every other way from one tie to the next', () => {
    expect(tieAfter(state('none'), 'follow', { open: true }).tie).toBe('following');
    expect(tieAfter(state('none', false, true), 'follow').tie).toBe('friends');
    expect(tieAfter(state('asked'), 'unfollow').tie).toBe('none');
    expect(tieAfter(state('none', false, true), 'accept', { back: true })).toEqual(state('friends'));
    expect(tieAfter(state('none', false, true), 'accept')).toEqual(state('follower'));
    expect(tieAfter(state('friends'), 'remove-follower')).toEqual(state('none'));
    expect(tieAfter(state('follower'), 'follow')).toEqual(state('asked', true));
    expect(tieAfter(state('friends'), 'block')).toEqual(state('blocked'));
  });
});

const profile = (more: Partial<PersonProfile> = {}): PersonProfile => ({
  person: sam, bio: null, look: { face: 'ginger', outfit: 'jumper', company: null, place: 'quay' }, tie: 'none', followsMe: false, asksMe: false, message: 'ask', open: false,
  counts: { followers: 3, following: 2, friends: 1 }, mutual: { people: [], total: 0 }, here: null, askMe: null, days: null, badges: null, photos: null, us: null, hidden: [], ...more,
});

describe('a profile', () => {
  it('keeps everything private in one line, and the lists closed', () => {
    render(<ProfilePage me="maya" initial={profile({ hidden: ['days', 'badges', 'photos', 'people', 'here'] })} />);
    expect(screen.getAllByText(/keeps the rest/)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /followers/ })).toBeNull();
    expect(screen.queryByText('Badges')).toBeNull();
  });
  it('says nothing about privacy when only the green dot is hidden', () => {
    render(<ProfilePage me="maya" initial={profile({ hidden: ['here'] })} />);
    expect(screen.queryByText(/keeps the rest/)).toBeNull();
    expect(screen.getByRole('button', { name: /followers/ })).toBeTruthy();
  });
  it('shows nothing but the way back for somebody I blocked', () => {
    render(<ProfilePage me="maya" initial={profile({ tie: 'blocked', message: 'none', askMe: ['trains'] })} />);
    expect(screen.getByText('Unblock')).toBeTruthy();
    expect(screen.queryByText('trains')).toBeNull();
  });
  it('lets me answer somebody who asked', async () => {
    answers.mockImplementation((url) => ({ body: url.endsWith('/act') ? state('friends') : profile({ tie: 'friends', followsMe: true }) }));
    render(<ProfilePage me="maya" initial={profile({ asksMe: true })} />);
    fireEvent.click(screen.getByText('Be friends'));
    await waitFor(() => expect(answers).toHaveBeenCalledWith('/api/people/act', { action: 'accept', userId: 'sam', back: true }));
    await waitFor(() => expect(screen.queryByText('Be friends')).toBeNull());
  });
  it('opens a chat with the question written', () => {
    render(<ProfilePage me="maya" initial={profile({ askMe: ['night trains'] })} />);
    expect(screen.getByText('night trains').closest('a')?.getAttribute('href')).toBe('/social?to=sam&text=Tell+me+about+night+trains');
  });
});

describe('a username', () => {
  const type = (value: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value } });
  const save = () => screen.getByText('Save') as HTMLButtonElement;
  it('is checked here first, then on the server, and only a free one can be saved', async () => {
    answers.mockImplementation((url) => ({ body: url.endsWith('=lena') ? { free: false, why: 'Somebody already has that one.' } : { free: true, why: null } }));
    render(<UsernameSheet value="maya" busy={false} onSave={vi.fn()} onClose={vi.fn()} />);
    expect(save().disabled).toBe(true);
    for (const [name, why] of [['ma', /At least 3/], ['ma-ya', /Only letters/], ['maya_', /starts and ends/]] as const) {
      type(name);
      expect(screen.getByRole('status').textContent).toMatch(why);
    }
    expect(answers).not.toHaveBeenCalled();
    type('lena');
    await screen.findByText('Somebody already has that one.');
    expect(save().disabled).toBe(true);
    type('@Maya2');
    await screen.findByText('@maya2 is yours if you want it');
    expect(save().disabled).toBe(false);
  });
});

it('groups what a search found, and leaves the titles out when there is one group', () => {
  const row = (username: string, tie: Tie, why: string | null = null): PersonRow => ({ person: { ...sam, id: username, username }, tie, followsMe: false, why });
  const [exact, friend, common, rest] = [row('len', 'none'), row('lena', 'friends'), row('lenny', 'none', 'Maya knows them'), row('lennart', 'none')];
  expect(groupsOf([exact, friend, common, rest], 'len').map(([title, rows]) => [title, rows.length])).toEqual([[null, 1], ['Your friends', 1], ['You have somebody in common', 1], ['Everybody else', 1]]);
  expect(groupsOf([friend], 'le')).toEqual([[null, [friend]]]);
});

it('never lets a photo leave an empty edge', () => {
  const wide = { naturalWidth: 2000, naturalHeight: 1000 };
  expect(moved(wide, WHOLE, 9, 9)).toMatchObject({ x: 0.5, y: 0 });
  expect(moved(wide, turned(WHOLE), 9, -9)).toMatchObject({ x: 0, y: -0.5 });
  expect(moved(wide, { ...WHOLE, zoom: 2 }, 0, 9).y).toBe(0.5);
});
