import { describe, expect, it } from 'vitest';
import type { Running, Seat, SocialCard, TodayPerson } from '../cards';
import { answersOf, isCard } from '../cards-ui/answers';
import { keepTreat } from '../cards-ui/sheets';
import { socialAttachItems } from '../cards-ui/SocialAttach';
import type { Look } from '../look';
import { clockText, isOver, leftOf, minutesText, serverNow, setServerTime, stayed } from '../today/time';
import { atItNow, elsewhere, lineOf, mayJoin, oneThing } from '../today/who';

const NOW = Date.parse('2026-12-25T18:00:00Z');
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();
const look: Look = { face: 'bun', outfit: 'coat', company: null, place: 'quay' };
const seat = (userId: string, more: Partial<Seat> = {}): Seat => ({ userId, name: userId, look, doing: null, left: false, went: null, ...more });
const clock = (seats: Seat[], ends = 20): Running => ({ id: 'c', hostId: seats[0].userId, chatId: 'chat', minutes: 25, place: 'beach', startedAt: at(ends - 25), endsAt: at(ends), seats, mine: false });
const person = (id: string, more: Partial<TodayPerson> = {}): TodayPerson => ({ id, name: id, username: id, image: null, look, streak: 0, in: false, inAt: null, here: false, line: 'not yet', excuse: null, nudged: false, cheered: false, lines: ['Hey'], runningId: null, ...more });
const me = { id: 'me', streak: 0, longest: 0, goal: 3, left: 3, done: false, guest: false, code: 'x', dressed: true, owned: [], own: look, week: [], pickedBy: null, restores: 0, extra: 0, lost: null };

describe('the time on a clock', () => {
  it('comes from when it ends, never below zero', () => {
    expect(leftOf(at(1), NOW)).toBe(60_000);
    expect(leftOf(at(-90), NOW)).toBe(0);
    expect(isOver(at(0), NOW)).toBe(true);
    expect(isOver(at(0), NOW - 1)).toBe(false);
  });
  it('reads as minutes and seconds, and shows 0:00 only once it is over', () => {
    expect(clockText(25 * 60_000)).toBe('25:00');
    expect(clockText(7_000)).toBe('0:07');
    expect(clockText(1)).toBe('0:01');
    expect(clockText(0)).toBe('0:00');
    expect(minutesText(60_000)).toBe('1 minute');
    expect(minutesText(59_999)).toBe('less than a minute');
  });
  it('counts whole minutes, at most up to the end', () => {
    expect(stayed({ startedAt: at(-10), endsAt: at(15) }, NOW)).toBe(10);
    expect(stayed({ startedAt: at(-120), endsAt: at(-95) }, NOW)).toBe(25);
  });
  it('follows the server when this device is wrong, but ignores the odd second', () => {
    const device = Date.now();
    setServerTime(new Date(device + 1000).toUTCString(), device);
    expect(Math.abs(serverNow() - Date.now())).toBeLessThan(50);
    setServerTime(new Date(device + 600_000).toUTCString(), device);
    expect(serverNow() - Date.now()).toBeGreaterThan(598_000);
    setServerTime(null);
    expect(serverNow() - Date.now()).toBeGreaterThan(598_000);
    setServerTime(new Date().toUTCString());
  });
});

describe('the one thing to do about somebody', () => {
  const today = (people: TodayPerson[], running: Running[] = [], guest = false) => ({ people, running, me: { ...me, guest } });
  const kind = (one: TodayPerson, all = today([one])) => oneThing(one, all, NOW)?.kind;
  it('fits what they are doing', () => {
    expect(kind(person('me'))).toBe('get-in');
    expect(kind(person('me', { in: true }))).toBe('dress');
    expect(kind(person('lena'))).toBe('nudge');
    expect(kind(person('lena', { in: true }))).toBe('cheer');
    expect(oneThing(person('lena', { in: true, cheered: true }), today([]), NOW)).toEqual({ kind: 'said', text: 'Flowers sent' });
    expect(oneThing(person('lena', { excuse: 'I’m on a train' }), today([]), NOW)).toEqual({ kind: 'said', text: 'Excused' });
  });
  it('offers one Join for everybody at the same clock, not to guests and not at the very end', () => {
    const running = clock([seat('kai'), seat('nora')]);
    const both = [person('kai', { runningId: 'c' }), person('nora', { runningId: 'c' })];
    expect(oneThing(both[0], today(both, [running]), NOW)).toMatchObject({ kind: 'join', many: true });
    expect(oneThing(both[1], today(both, [running]), NOW)).toBeNull();
    expect(oneThing(both[0], today(both, [running], true), NOW)).toBeNull();
    expect(oneThing(both[0], today(both, [clock(running.seats, 1)]), NOW)).toBeNull();
    expect(atItNow(today(both, [running]), NOW)).toMatchObject([{ from: 0, to: 1, names: 'kai and nora' }]);
    expect(lineOf(both[0], [running], NOW)).toBe('20 minutes to go');
  });
  it('offers clocks of people who are not in my photo on their own', () => {
    const running = [clock([seat('kai')]), { ...clock([seat('stranger')]), id: 'far' }];
    expect(elsewhere(today([person('kai', { runningId: 'c' })], running), NOW).map(({ id }) => id)).toEqual(['far']);
    expect(elsewhere(today([], running, true), NOW)).toEqual([]);
  });
  it('lets nobody sit down twice, but back in after standing up', () => {
    expect(mayJoin(clock([seat('kai'), seat('me')]), 'me', NOW)).toBe(false);
    expect(mayJoin(clock([seat('kai'), seat('me', { left: true })]), 'me', NOW)).toBe(true);
    expect(mayJoin(clock(Array.from({ length: 8 }, (_, index) => seat(`p${index}`))), 'me', NOW)).toBe(false);
  });
});

describe('what a card asks of whom', () => {
  const asks = (card: SocialCard, mine: boolean) => answersOf(card, { mine, meId: 'me', now: NOW });
  it('asks only the one it was sent to', () => {
    const nudge = { card: 'nudge', id: 'n', line: 'Hey', answer: null, came: false } as const;
    expect(asks(nudge, false)).toEqual(['coming', 'excuse']);
    expect(asks(nudge, true)).toEqual([]);
    expect(asks({ ...nudge, answer: 'I’m on a train' }, false)).toEqual([]);
    expect(asks({ ...nudge, came: true }, false)).toEqual([]);
    const present = { card: 'present', id: 'p', ready: false, opened: false, item: null, text: null } as const;
    expect(asks(present, false)).toEqual(['get-in']);
    expect(asks({ ...present, ready: true }, false)).toEqual(['open']);
    expect(asks({ ...present, ready: true }, true)).toEqual([]);
    const claim = { card: 'claim', id: 'c', text: 'An octopus has three hearts.', result: null } as const;
    expect(asks(claim, false)).toEqual(['true', 'nonsense']);
    expect(asks({ ...claim, result: { right: true, truth: true, why: '' } }, false)).toEqual([]);
    expect(asks({ card: 'cheer', id: 'c', line: 'Bravo' }, false)).toEqual([]);
  });
  it('goes through a promise', () => {
    const promise = { card: 'promise', id: 'p', title: '15 minutes a day', status: 'PROPOSED', days: 7, endsAt: null, sides: [], treats: [] } as const;
    expect(asks({ ...promise, sides: [], treats: [] }, false)).toEqual(['accept', 'not-now']);
    expect(asks({ ...promise, sides: [], treats: [] }, true)).toEqual(['take-back']);
    expect(asks({ ...promise, sides: [], treats: [], status: 'ACTIVE' }, false)).toEqual([]);
    expect(asks({ ...promise, sides: [], treats: ['me'], status: 'KEPT' }, true)).toEqual(['dress']);
    expect(asks({ ...promise, sides: [], treats: ['lena'], status: 'KEPT' }, true)).toEqual([]);
  });
  it('shows my own clock, offers a place at another one, and only a print once it is over', () => {
    const card = (seats: Seat[], ends = 20, over = false): SocialCard => ({ ...clock(seats, ends), card: 'together', over });
    expect(asks(card([seat('lena')]), false)).toEqual(['join', 'not-now']);
    expect(asks(card([seat('lena'), seat('me')]), false)).toEqual(['show']);
    expect(asks(card([seat('me')]), true)).toEqual(['show']);
    expect(asks(card([seat('lena')], 1), false)).toEqual([]);
    expect(asks(card([seat('lena')], -1), false)).toEqual([]);
    expect(asks(card([seat('lena')], 20, true), false)).toEqual([]);
  });
  it('draws nothing it does not know', () => {
    expect([null, undefined, 'nudge', {}, { card: 'something-new' }].some(isCard)).toBe(false);
    expect(isCard({ card: 'cheer' })).toBe(true);
  });
});

describe('what the plus of a chat offers', () => {
  const lena = { id: 'lena', username: 'lena', name: 'Lena', image: null, here: false, lastHere: null, friend: true, blocked: false } as NonNullable<Parameters<typeof socialAttachItems>[0]['chat']['person']>;
  const chat = { id: 'chat', kind: 'DIRECT' as const, title: 'Lena', person: lena, canWrite: true };
  const labels = (one: Parameters<typeof socialAttachItems>[0]['chat']) => socialAttachItems({ chat: one }).map((item) => (item === 'line' ? item : item.label));
  it('is everything between friends and one thing in a group', () => {
    expect(labels(chat)).toEqual(['Do something together', 'Leave something', 'Promise something', 'True or nonsense']);
    expect(labels({ ...chat, kind: 'GROUP', title: 'Night owls', person: null })).toEqual(['Do something together']);
  });
  it('is nothing with somebody who is no friend, in my notes, or where I cannot write', () => {
    expect(labels({ ...chat, person: { ...lena, friend: false } })).toEqual([]);
    expect(labels({ ...chat, kind: 'SAVED', person: null })).toEqual([]);
    expect(labels({ ...chat, kind: 'COHORT', person: null })).toEqual([]);
    expect(labels({ ...chat, canWrite: false })).toEqual([]);
  });
  it('lets me dress them while a kept promise says so', () => {
    keepTreat('lena', 'p', true);
    expect(labels(chat)).toContain('Dress them');
    keepTreat('lena', 'p', false);
    expect(labels(chat)).not.toContain('Dress them');
  });
});
