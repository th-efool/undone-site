// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { chatApi } from '../api';
import { loadRow } from '../list/loadRow';
import { loadMessage } from '../room/loadMessage';
import { chatStore } from '../store';
import { chat, maya, message } from './made';

vi.mock('../api', async (real) => {
  const { ChatError } = await real<typeof import('../api')>();
  return { ChatError, upload: vi.fn(), chatApi: Object.fromEntries(['home', 'sync', 'details', 'messages', 'send', 'act', 'mine', 'open'].map((name) => [name, vi.fn()])) };
});
const api = vi.mocked(chatApi);
const person = (id: string, change = {}) => ({ id, name: id, fullName: id, username: id, image: null, here: false, lastHere: null, friend: true, blocked: false, ...change });
const lena = chat('lena', { person: person('Lena') });
const all = [
  lena, chat('tom', { person: person('Tom') }), chat('stranger', { person: person('Kai', { friend: false }) }),
  chat('owls', { kind: 'GROUP', title: 'Night owls', person: null }), chat('closed', { person: person('Nora'), canWrite: false }), chat('notes', { kind: 'SAVED', title: 'My notes', person: null }),
];
const ui = { show: vi.fn(), reply: vi.fn() };
const [say, tell] = [vi.fn(), vi.fn()];

const load = async (guest = false) => {
  api.home.mockResolvedValue({ me: maya, guest, chats: all, fresh: [], requests: [], cursor: '1' });
  await chatStore.load();
};
beforeEach(async () => {
  vi.clearAllMocks();
  document.body.innerHTML = `<section><ul>${all.map(({ id }) => `<a data-row="${id}"><b></b></a>`).join('')}</ul></section><main data-pane-of="lena"><div data-write><p data-line-in></p></div></main><aside data-about="owls"></aside>`;
  await load();
});
const on = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const row = (id: string) => on(`[data-row="${id}"]`);

describe('a chat that is lifted out of the list', () => {
  const lift = (of = lena) => loadRow(of, row(of.id), { ui, say, tell } as never);
  it('makes a new group with the friend it is put on', () => {
    const goal = lift()!.goal!(row('tom').querySelector('b')!);
    expect(goal?.says).toBe('New group with Lena and Tom');
    goal!.run();
    expect(ui.show).toHaveBeenCalledWith({ kind: 'new-group', people: [expect.objectContaining({ id: 'Tom' }), expect.objectContaining({ id: 'Lena' })] });
  });
  it('invites into a group, from its row and from its open page', () => {
    for (const under of [row('owls'), on('aside')]) expect(lift()!.goal!(under)?.says).toBe('Invite Lena to Night owls');
  });
  it('does nothing on itself, on somebody who is no friend, or for one', () => {
    expect(lift()!.goal!(row('lena'))).toBeNull();
    expect(lift()!.goal!(row('stranger'))).toBeNull();
    expect(lift(all[2])!.goal!(row('tom'))).toBeNull();
  });
  it('opens on the page beside the list, unless it is open there', () => {
    expect(lift()!.goal!(on('main'))).toBeNull();
    expect(lift(all[1])!.goal!(on('main'))?.says).toBe('Open Tom');
  });
  it('stays where it is for a guest', async () => { await load(true); expect(lift()).toBeNull(); });
});

describe('a message that is lifted', () => {
  const lift = (change = {}) => loadMessage(message(1, { chatId: 'lena', ...change }), lena, on('main'), { ...ui, say, tell } as never);
  it('is answered on the writing line', () => {
    lift()!.goal!(on('[data-write]'))!.run();
    expect(ui.reply).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1' }));
  });
  it('goes on to a chat I can write in, and Undo stops it before it leaves', () => {
    vi.useFakeTimers();
    const goal = lift()!.goal!(row('tom'))!;
    expect(goal.says).toBe('Send it to Tom');
    goal.run();
    expect(api.act).not.toHaveBeenCalled();
    say.mock.lastCall![1].onPick();
    vi.runAllTimers();
    expect(api.act).not.toHaveBeenCalled();
    goal.run();
    vi.runAllTimers();
    expect(api.act).toHaveBeenCalledWith(expect.objectContaining({ action: 'forward', messageIds: ['m1'], chatIds: ['tom'] }));
    vi.useRealTimers();
  });
  it('does not go to its own chat or a closed one', () => {
    expect(lift()!.goal!(row('lena'))).toBeNull();
    expect(lift()!.goal!(row('closed'))).toBeNull();
    expect(lift()!.goal!(row('notes'))?.says).toBe('Keep it in my notes');
  });
  it('offers only what the menu does', async () => {
    expect(lift()!.zones!.map(({ key }) => key)).toEqual(expect.arrayContaining(['forward', 'copy']));
    await load(true);
    expect(lift()?.zones?.map(({ key }) => key) ?? []).not.toContain('delete');
    expect(lift()?.goal?.(row('tom')) ?? null).toBeNull();
  });
});
