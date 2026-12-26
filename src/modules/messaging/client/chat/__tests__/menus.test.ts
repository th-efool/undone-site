import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type ChatMessage, type ChatRow, type GroupMember } from '../../../shared/chat';
import { chatItems, headerItems, mayTakeBack, memberItems, messageItems } from '../menus/items';

const NOW = Date.parse('2026-12-25T12:00:00Z');
const hoursAgo = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();
const person = (id: string) => ({ id, name: id, fullName: id, username: id, image: null });
const chat = (change: Partial<ChatRow> = {}) => ({ id: 'c', kind: 'DIRECT', person: { ...person('lena'), here: false, lastHere: null, friend: true, blocked: false }, members: 2, canWrite: true, ...change }) as ChatRow;
const group = (change: Partial<ChatRow> = {}) => chat({ kind: 'GROUP', person: null, members: 5, ...change });
const message = (change: Partial<ChatMessage> = {}) => ({ id: 'm', kind: 'TEXT', text: 'hello', mine: true, at: hoursAgo(1), gone: false, forwardedFrom: null, poll: null, files: [], ...change }) as ChatMessage;
const as = (myRole: 'OWNER' | 'ADMIN' | 'MEMBER', rules = DEFAULT_RULES) => ({ myRole, rules });
const items = (of: ChatMessage, inside = chat(), mine?: ReturnType<typeof as>, guest = false) => messageItems(of, inside, mine, guest, NOW).filter((key) => key !== 'line');

describe('message menu', () => {
  it('offers everything for a fresh message of mine', () => {
    expect(items(message())).toEqual(['react', 'reply', 'edit', 'copy', 'link', 'pin', 'forward', 'select', 'delete']);
  });
  it('lets me report others and change only my own', () => {
    expect(items(message({ mine: false }))).toEqual(['react', 'reply', 'copy', 'link', 'pin', 'forward', 'select', 'report', 'delete']);
  });
  it('stops editing after two days, and never edits what somebody else said first', () => {
    expect(items(message({ at: hoursAgo(49) }))).not.toContain('edit');
    expect(items(message({ forwardedFrom: person('kai') }))).not.toContain('edit');
  });
  it('shows who saw it only for my own, in a group, for seven days, up to a hundred people', () => {
    expect(items(message(), group(), as('MEMBER'))).toContain('seen');
    expect(items(message({ mine: false }), group(), as('MEMBER'))).not.toContain('seen');
    expect(items(message({ at: hoursAgo(24 * 8) }), group(), as('MEMBER'))).not.toContain('seen');
    expect(items(message(), group({ members: 101 }), as('MEMBER'))).not.toContain('seen');
    expect(items(message())).not.toContain('seen');
  });
  it('pins in a group only for those who may', () => {
    expect(items(message(), group(), as('MEMBER'))).not.toContain('pin');
    expect(items(message(), group(), as('MEMBER', { ...DEFAULT_RULES, pin: true }))).toContain('pin');
    expect(items(message(), group(), as('ADMIN'))).toContain('pin');
  });
  it('keeps a card between friends where it is', () => {
    expect(items(message({ kind: 'CARD' }))).toEqual(['react', 'reply', 'select', 'delete']);
    expect(mayTakeBack(message({ kind: 'CARD' }), chat(), undefined, NOW)).toBe(false);
  });
  it('closes a poll of mine once', () => {
    const poll = { question: '?', options: [], hidden: false, many: false, quiz: null, closed: false, total: 0 };
    expect(items(message({ kind: 'POLL', text: '', poll }))).toContain('close-poll');
    expect(items(message({ kind: 'POLL', text: '', poll: { ...poll, closed: true } }))).not.toContain('close-poll');
  });
  it('is nearly empty for guests, notes about the group and messages on their way', () => {
    expect(items(message(), chat(), undefined, true)).toEqual(['copy']);
    expect(items(message({ kind: 'SERVICE' }))).toEqual([]);
    expect(items(message({ gone: true }))).toEqual([]);
    expect(messageItems({ ...message(), state: 'failed' }, chat(), undefined, false, NOW)).toEqual(['copy']);
  });
});

describe('taking a message back', () => {
  it('works for my own for two days, and for admins of a group', () => {
    expect(mayTakeBack(message(), chat(), undefined, NOW)).toBe(true);
    expect(mayTakeBack(message({ at: hoursAgo(49) }), chat(), undefined, NOW)).toBe(false);
    expect(mayTakeBack(message({ mine: false }), chat(), as('OWNER'), NOW)).toBe(false);
    expect(mayTakeBack(message({ mine: false }), group(), as('ADMIN'), NOW)).toBe(true);
    expect(mayTakeBack(message({ mine: false }), group(), as('MEMBER'), NOW)).toBe(false);
    expect(mayTakeBack(message(), chat({ kind: 'SAVED', person: null }), undefined, NOW)).toBe(false);
  });
});

describe('chat and header menus', () => {
  it('fits the kind of chat', () => {
    expect(chatItems(chat(), false)).toEqual(['pin', 'mute', 'unread', 'archive', 'line', 'empty', 'delete-chat', 'block']);
    expect(chatItems(group(), false).at(-1)).toBe('leave');
    expect(chatItems(chat({ kind: 'SAVED', person: null }), false)).not.toContain('mute');
    expect(chatItems(chat({ kind: 'COHORT', person: null }), false)).not.toContain('leave');
    expect(headerItems(chat(), false)).toEqual(['search', 'mute', 'place', 'select', 'line', 'empty', 'block', 'report']);
  });
  it('shows what goes out later only while something waits', () => {
    expect(headerItems(chat(), false, true)).toContain('later');
  });
  it('lifts a block instead of blocking twice', () => {
    const blocked = chat({ person: { ...chat().person!, blocked: true } });
    expect(chatItems(blocked, false)).toContain('unblock');
    expect(chatItems(blocked, false)).not.toContain('block');
  });
  it('gives guests nothing to change', () => {
    expect(chatItems(chat(), true)).toEqual([]);
    expect(headerItems(chat(), true)).toEqual(['search']);
  });
});

describe('member menu', () => {
  const member = (role: GroupMember['role']) => ({ person: person('kai'), role }) as GroupMember;
  const over = (role: GroupMember['role'], mine: GroupMember['role']) => memberItems(member(role), mine, 'maya', false).slice(3);
  it('gives the owner every say and admins a say over members', () => {
    expect(over('MEMBER', 'OWNER')).toEqual(['admin', 'owner', 'remove']);
    expect(over('ADMIN', 'OWNER')).toEqual(['member', 'owner', 'remove']);
    expect(over('MEMBER', 'ADMIN')).toEqual(['remove']);
    expect(over('ADMIN', 'ADMIN')).toEqual([]);
    expect(over('OWNER', 'ADMIN')).toEqual([]);
    expect(memberItems(member('MEMBER'), 'MEMBER', 'maya', false)).toEqual(['message', 'profile']);
  });
  it('has no "Message" for myself', () => { expect(memberItems(member('OWNER'), 'OWNER', 'kai', false)).toEqual(['profile']); });
  it('lets an admin stop', () => { expect(memberItems(member('ADMIN'), 'ADMIN', 'kai', false)).toEqual(['profile', 'line', 'member']); });
});
