// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HoldButton } from '../components/HoldButton';
import { inTheWay } from '../hooks/usePanels';
import { BringFriends, TAKE_BACK_MS } from '../room/components/BringFriends';
import { RoomName } from '../room/components/RoomName';
import type { RoomPanelId } from '../types';
import { copyRoomLink } from '../utils/copyRoomLink';

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('bringing a friend', () => {
  const sent: { url: string; body: Record<string, string> }[] = [];
  let room = 0;
  beforeEach(() => {
    sent.length = 0;
    room += 1;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') sent.push({ url, body: JSON.parse(String(init.body)) });
      const people = ['nora', 'tom'].map((id) => ({ person: { id, name: id, fullName: id, username: id, image: null }, tie: 'friends', followsMe: true, why: null }));
      return { ok: true, json: async () => (init?.method === 'POST' ? { chat: { id: 'chat-1' } } : { people, next: null }) } as Response;
    }));
  });
  const show = async (here: string[] = []) => {
    const view = render(<QueryClientProvider client={new QueryClient()}><BringFriends bring={{ me: 'me', title: 'Quiet corner', url: `https://undone.test/studyroom/${room}` }} here={here} onNotify={vi.fn()} /></QueryClientProvider>);
    await screen.findByRole('button', { name: 'Ask nora to come' });
    vi.useFakeTimers();
    return view;
  };
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

  it('leaves out whoever is here already', async () => {
    await show(['tom']);
    expect(screen.queryByRole('button', { name: 'Ask tom to come' })).toBeNull();
  });

  it('sends nothing when it is taken back', async () => {
    await show();
    press('Ask nora to come');
    press('Take the invitation to nora back');
    await act(() => vi.advanceTimersByTimeAsync(TAKE_BACK_MS * 2));
    expect(sent).toEqual([]);
    expect(screen.getByRole('button', { name: 'Ask nora to come' })).toBeTruthy();
  });

  it('writes once, with the way in', async () => {
    await show();
    press('Ask nora to come');
    await act(() => vi.advanceTimersByTimeAsync(TAKE_BACK_MS + 50));
    expect(sent.map(({ url }) => url.replace(/^.*\/api/, '/api'))).toEqual(['/api/chat/open', '/api/chat/chat-1/messages']);
    expect(sent[0].body).toEqual({ userId: 'nora' });
    expect(sent[1].body.text).toContain(`Quiet corner. Come and study with me: https://undone.test/studyroom/${room}`);
    expect((screen.getByRole('button', { name: 'nora was asked' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('still sends when the panel is closed right after', async () => {
    const { unmount } = await show();
    press('Ask nora to come');
    unmount();
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(sent).toHaveLength(2);
  });
});

describe('the name of the room', () => {
  it('is only a name for whoever may not change it', () => {
    render(<RoomName title="Den" />);
    expect(screen.getByRole('heading', { name: 'Den' })).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is kept with Enter, thrown away with Escape, and never empty', () => {
    const rename = vi.fn();
    render(<RoomName title="Den" onRename={rename} />);
    const write = (value: string) => { fireEvent.click(screen.getByRole('button', { name: 'Den' })); const field = screen.getByRole('textbox'); fireEvent.change(field, { target: { value } }); return field; };
    fireEvent.keyDown(write('Other'), { key: 'Escape' });
    fireEvent.submit(write('   ').closest('form')!);
    fireEvent.submit(write('Den').closest('form')!);
    expect(rename).not.toHaveBeenCalled();
    fireEvent.submit(write(' Cave ').closest('form')!);
    expect(rename).toHaveBeenCalledExactlyOnceWith('Cave');
  });
});

it('a button that is held goes on until it is let go', () => {
  vi.useFakeTimers();
  const step = vi.fn();
  render(<HoldButton onStep={step}>More</HoldButton>);
  const button = screen.getByRole('button');
  fireEvent.click(button);
  expect(step).toHaveBeenCalledTimes(1);
  fireEvent.pointerDown(button);
  act(() => { vi.advanceTimersByTime(420 + 110 * 3); });
  fireEvent.pointerUp(button);
  fireEvent.click(button);
  act(() => { vi.advanceTimersByTime(1000); });
  expect(step).toHaveBeenCalledTimes(5);
});

describe('panels that get in each other’s way', () => {
  const [left, right] = [document.createElement('div'), document.createElement('div')];
  const put = (column: HTMLElement, x: number, y: number, width: number, height: number) => {
    const el = document.createElement('section');
    for (const [key, value] of Object.entries({ offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height })) Object.defineProperty(el, key, { value });
    column.append(el);
    return el;
  };
  const at: Partial<Record<RoomPanelId, HTMLElement>> = { chat: put(left, 0, 0, 340, 400), people: put(left, 0, 420, 300, 200), timer: put(right, 700, 0, 300, 450), video: put(right, 300, 0, 340, 300) };
  const find = (id: RoomPanelId) => at[id] ?? null;

  it('leaves everything alone that has room', () => expect(inTheWay(['chat', 'people', 'timer'], {}, find)).toBeNull());
  it('puts the oldest away, never the new one, and the timer last', () => expect(inTheWay(['timer', 'chat', 'people', 'video'], {}, find)).toBe('chat'));
  it('does not count what somebody put there', () => expect(inTheWay(['timer', 'chat', 'video'], { chat: { x: 1, y: 1 } }, find)).toBeNull());
  it('stays out of the way of the dots', () => expect(inTheWay(['chat', 'video', 'more'], {}, find)).toBeNull());
});

it('hands the link to the share sheet of a phone, and says nothing when that is closed again', async () => {
  const share = vi.fn().mockRejectedValue(new DOMException('', 'AbortError'));
  vi.stubGlobal('navigator', { share });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const notify = vi.fn();
  await copyRoomLink('den', null, notify);
  await waitFor(() => expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: expect.stringMatching(/\/studyroom\/den$/) })));
  expect(notify).not.toHaveBeenCalled();
});
