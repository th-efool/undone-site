// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chatApi } from '../api';
import { Account } from '../dialogs/Account';
import { FreshRow } from '../list/Row';
import { chatStore } from '../store';
import { ChatUiContext, type ChatUi } from '../ui';
import { useAddress } from '../useAddress';
import { WriteLine } from '../write/WriteLine';
import { chat, lena, maya } from './made';

const { push, signOut, address } = vi.hoisted(() => ({ push: vi.fn(), signOut: vi.fn(async () => undefined), address: { params: new URLSearchParams() } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), useSearchParams: () => address.params }));
vi.mock('next-auth/react', () => ({ signOut }));

const friend = { person: { ...lena, here: false, lastHere: null }, since: '2026-12-25T12:00:00.000Z' };
const show = vi.fn();
const ui = { show } as unknown as ChatUi;
const home = async (guest: boolean) => {
  vi.spyOn(chatApi, 'home').mockResolvedValue({ me: maya, guest, chats: [], fresh: [friend], requests: [], cursor: '1' });
  await chatStore.load();
};
const Address = () => { useAddress(show); return null; };
let openWith: ReturnType<typeof vi.spyOn>;
beforeEach(() => { vi.clearAllMocks(); address.params = new URLSearchParams(); openWith = vi.spyOn(chatStore, 'openWith').mockResolvedValue(chat('c1')); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('a friend I never wrote to', () => {
  const tap = () => { render(<ChatUiContext.Provider value={ui}><ul><FreshRow friend={friend} stop /></ul></ChatUiContext.Provider>); fireEvent.click(screen.getByRole('link', { name: /Lena/ })); };
  it('opens the chat', async () => {
    await home(false);
    tap();
    expect(openWith).toHaveBeenCalledExactlyOnceWith({ userId: 'lena' });
    expect(show).not.toHaveBeenCalled();
  });
  it('says how to write on the shared guest account', async () => {
    await home(true);
    tap();
    expect(show).toHaveBeenCalledExactlyOnceWith({ kind: 'account', userId: 'lena' });
    expect(openWith).not.toHaveBeenCalled();
  });
});

describe('from the guest account to one of my own', () => {
  it('signs the guest out first and comes back to the person with the words', async () => {
    await home(true);
    render(<Account userId="lena" text="hi & hello" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(signOut).toHaveBeenCalledExactlyOnceWith({ redirectTo: `/auth?returnTo=${encodeURIComponent('/social?to=lena&text=hi+%26+hello')}` }));
  });
  it('leads to their page too', async () => {
    await home(true);
    render(<Account userId="lena" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'See their page' }));
    expect(push).toHaveBeenCalledExactlyOnceWith('/u/lena');
    expect(signOut).not.toHaveBeenCalled();
  });
  it('works from the closed writing line', async () => {
    await home(true);
    render(<ChatUiContext.Provider value={ui}><WriteLine chat={chat('c1')} insert={{ current: null }} /></ChatUiContext.Provider>);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to write' }));
    expect(signOut).toHaveBeenCalledExactlyOnceWith({ redirectTo: `/auth?returnTo=${encodeURIComponent('/social?to=lena')}` });
  });
});

describe('a link to write to somebody', () => {
  it('asks a guest and opens no chat', async () => {
    await home(true);
    address.params = new URLSearchParams('to=lena&text=hi');
    render(<Address />);
    expect(show).toHaveBeenCalledExactlyOnceWith({ kind: 'account', userId: 'lena', text: 'hi' });
    expect(openWith).not.toHaveBeenCalled();
  });
  it('opens the chat for everybody else', async () => {
    await home(false);
    address.params = new URLSearchParams('to=lena');
    render(<Address />);
    expect(openWith).toHaveBeenCalledExactlyOnceWith({ userId: 'lena' });
    await waitFor(() => expect(window.location.search).toBe('?chat=c1'));
    expect(show).not.toHaveBeenCalled();
  });
});
