// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chatApi } from '../api';
import { chatStore, mergeMessages, type Shown } from '../store';
import { chat, maya, message } from './made';

vi.mock('../api', async (real) => {
  const { ChatError } = await real<typeof import('../api')>();
  return { ChatError, upload: vi.fn(), chatApi: Object.fromEntries(['home', 'sync', 'details', 'messages', 'send', 'act', 'mine', 'open'].map((name) => [name, vi.fn()])) };
});
const api = vi.mocked(chatApi);
const room = () => chatStore.get().rooms.c1;
let stop = () => {};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  api.home.mockResolvedValue({ me: maya, guest: false, chats: [chat('c1')], fresh: [], requests: [], cursor: '1' });
  api.messages.mockResolvedValue({ messages: [message(1), message(2)], older: false, newer: false, readSeq: 1 });
  api.mine.mockResolvedValue({ chat: null });
  api.sync.mockResolvedValue({ cursor: '2' });
  stop = chatStore.start();
  await chatStore.load();
  chatStore.open('c1');
  await chatStore.reload('c1');
});
afterEach(() => { stop(); chatStore.open(null); vi.useRealTimers(); vi.clearAllMocks(); });

describe('mergeMessages', () => {
  const waiting: Shown = { ...message(9), id: 'mine', clientId: 'mine', state: 'sending' };
  it('sorts, replaces, hides, and keeps what is on its way at the end', () => {
    expect(mergeMessages([message(2), waiting], [message(3), message(1), message(2, { text: 'new' })], ['m3']).map(({ text }) => text)).toEqual(['words 1', 'new', 'words 9']);
  });
  it('swaps a message on its way for the real one', () => {
    expect(mergeMessages([waiting], [message(5, { clientId: 'mine' })])).toEqual([message(5, { clientId: 'mine' })]);
  });
});

describe('sending', () => {
  it('shows it at once and empties the draft', async () => {
    let arrive = () => {};
    api.send.mockImplementation((_, body) => new Promise((done) => { arrive = () => done(message(3, { mine: true, clientId: body.clientId, text: body.text })); }));
    chatStore.draft('c1', 'hey');
    const sent = chatStore.send('c1', { text: 'hey' });
    await vi.waitFor(() => expect(room().messages.at(-1)).toMatchObject({ text: 'hey', state: 'sending' }));
    expect(chatStore.get().chats.c1.draft).toBeNull();
    arrive();
    await sent;
    expect(room().messages.map(({ text, state }) => [text, state])).toEqual([['words 1', undefined], ['words 2', undefined], ['hey', undefined]]);
  });
  it('keeps what did not go through, and tries again', async () => {
    api.send.mockRejectedValueOnce(new Error('You seem to be offline.'));
    await chatStore.send('c1', { text: 'hey' });
    const failed = room().messages.at(-1)!;
    expect(failed).toMatchObject({ state: 'failed', why: 'You seem to be offline.' });
    api.send.mockImplementation(async (_, body) => message(3, { mine: true, clientId: body.clientId, text: body.text }));
    await chatStore.retry('c1', failed.clientId!);
    expect(room().messages.at(-1)).toMatchObject({ id: 'm3', text: 'hey' });
  });
});

describe('changing', () => {
  it('reacts at once and puts it back when refused', async () => {
    let refuse!: (error: Error) => void;
    api.act.mockReturnValue(new Promise((_, reject) => { refuse = reject; }));
    const done = chatStore.act({ action: 'react', messageId: 'm2', emoji: '🔥', on: true });
    expect(room().messages[1].reactions).toMatchObject([{ emoji: '🔥', count: 1, mine: true }]);
    refuse(new Error('no'));
    await expect(done).rejects.toThrow('no');
    expect(room().messages).toEqual([message(1), message(2)]);
  });
});

describe('an open chat', () => {
  it('stays when it is from somebody who still asks me', async () => {
    api.sync.mockResolvedValue({ cursor: '3', goneChats: ['c1'], requests: [{ id: 'c1', kind: 'CHAT', person: maya, text: 'Hi', mutual: 0, at: '2026-12-25T00:00:00Z' }] });
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(10);
    expect(chatStore.get().openId).toBe('c1');
    expect(chatStore.get().chats.c1).toBeDefined();
  });
  it('closes when it is no longer mine', async () => {
    api.sync.mockResolvedValue({ cursor: '3', goneChats: ['c1'] });
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(10);
    expect(chatStore.get()).toMatchObject({ openId: null, chats: {} });
  });
});

describe('drafts', () => {
  it('written before the first answer came are kept', async () => {
    chatStore.draft('c1', 'Tell me about geese');
    await chatStore.load();
    expect(chatStore.get().chats.c1.draft).toBe('Tell me about geese');
  });
  it('are not overwritten by old news', async () => {
    chatStore.draft('c1', 'half a thought');
    api.home.mockResolvedValue({ me: maya, guest: false, chats: [chat('c1')], fresh: [], requests: [], cursor: '1' });
    api.sync.mockResolvedValue({ cursor: '3', chats: [chat('c1', { unread: 1 })] });
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(10);
    expect(chatStore.get().chats.c1).toMatchObject({ unread: 1, draft: 'half a thought' });
  });
});
