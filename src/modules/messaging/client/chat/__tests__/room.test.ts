import { describe, expect, it } from 'vitest';
import { albumOf } from '../room/albumRows';
import { firstNew, group, keyOf } from '../room/runs';
import { shares } from '../room/shares';
import { mark, split, unfinished } from '../write/marks';
import { linesOf } from '../list/order';
import { chat, lena, message } from './made';

const shape = (messages: ReturnType<typeof message>[], line: number | null = null) => group(messages, line).map(({ runs }) => runs.map((run) => run.messages.map(({ seq }) => seq)));

describe('runs', () => {
  it('keeps one person together for two minutes', () => expect(shape([message(1), message(3), message(6), message(7, { mine: true })])).toEqual([[[1, 3], [6], [7]]]));
  it('begins again at a new day, a service line and the unread line', () => {
    expect(shape([message(1), message(2, { at: new Date(2026, 11, 26).toISOString() })])).toEqual([[[1]], [[2]]]);
    expect(shape([message(1), message(2, { kind: 'SERVICE' }), message(3)])).toEqual([[[1], [2], [3]]]);
    expect(shape([message(1), message(2)], 2)).toEqual([[[1], [2]]]);
  });
  it('keeps the key of a message once the server knows it', () => expect(keyOf(message(1, { id: 'x', clientId: 'mine' }))).toBe('mine'));
});

describe('the unread line', () => {
  it('goes above the first message of somebody else', () => {
    expect(firstNew([message(1), message(2, { mine: true }), message(3, { kind: 'SERVICE' }), message(4), message(5)], 1)).toBe(4);
    expect(firstNew([message(1), message(2, { mine: true })], 1)).toBeNull();
  });
});

describe('albums and polls', () => {
  const file = (id: number) => ({ id: `${id}`, name: '', type: 'image/webp', bytes: 1, url: '', width: 400, height: 300 });
  it('shows every picture once', () => {
    for (let count = 1; count <= 10; count++) expect(albumOf(Array.from({ length: count }, (_, id) => file(id))).flatMap(({ cells }) => cells.map(({ index }) => index))).toEqual(Array.from({ length: count }, (_, id) => id));
  });
  it('adds up to a hundred', () => {
    expect(shares([1, 1, 1], 3, false)).toEqual([34, 33, 33]);
    expect(shares([2, 1], 2, true)).toEqual([100, 50]);
    expect(shares([0, 0], 0, false)).toEqual([0, 0]);
  });
});

describe('writing', () => {
  it('puts a mark on and takes it off', () => {
    expect(mark('say hey now', 4, 8, '**')).toEqual({ from: 4, to: 7, text: '**hey**', start: 6, end: 9 });
    expect(mark('say **hey** now', 6, 9, '**')).toEqual({ from: 4, to: 11, text: 'hey', start: 4, end: 7 });
    expect(mark('   ', 0, 3, '_')).toBeNull();
  });
  it('knows a name or an emoji being typed', () => {
    expect(unfinished('hi @Le', 6)).toEqual({ sign: '@', word: 'le', from: 3 });
    expect(unfinished(':smi', 4)).toEqual({ sign: ':', word: 'smi', from: 0 });
    expect(['a@le', 'at 7:30', 'ok :)', ': s'].map((text) => unfinished(text, text.length))).toEqual([null, null, null, null]);
  });
  it('cuts what is too long at a word', () => {
    expect(split('one two three', 8)).toEqual(['one two', 'three']);
    expect(split('x'.repeat(20), 8).join('')).toHaveLength(20);
    expect(split('  ')).toEqual([]);
  });
});

describe('the list', () => {
  const state = {
    openId: null,
    chats: { a: chat('a', { movedAt: '2026-12-01', pinned: true }), b: chat('b', { kind: 'GROUP', person: null, movedAt: '2026-12-20', unread: 2 }), c: chat('c', { archived: true, person: null }) },
    fresh: [{ person: { ...lena, id: 'sam', here: false, lastHere: null }, since: '2026-12-22' }, { person: { ...lena, here: false, lastHere: null }, since: '2026-12-24' }],
  };
  const ids = (...args: [Parameters<typeof linesOf>[1], boolean]) => linesOf(state, ...args).map(({ id }) => id);
  it('has pinned chats first, then chats and new friends by time, nobody twice', () => expect(ids('all', false)).toEqual(['a', 'sam', 'b']));
  it('filters', () => {
    expect(ids('unread', false)).toEqual(['b']);
    expect(ids('groups', false)).toEqual(['b']);
    expect(ids('all', true)).toEqual(['c']);
  });
});
