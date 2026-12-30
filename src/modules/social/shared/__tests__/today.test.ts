import { describe, expect, it } from 'vitest';
import type { SocialCard, TodayPerson } from '../cards';
import { answersOf, isCard } from '../cards-ui/answers';
import { socialAttachItems } from '../cards-ui/SocialAttach';
import { EMPTY } from '../moments/memory';
import { inWords, linesFor, studyingNow, touchOf } from '../today/who';

const person = (id: string, more: Partial<TodayPerson> = {}): TodayPerson => ({ id, name: id, username: id, image: null, look: { shape: 'bean', color: 'teal' }, streak: 0, in: false, inAt: null, here: false, line: 'not up yet', excuse: null, nudged: false, cheered: false, lines: ['Hey'], room: null, away: null, bracelet: null, rank: null, ...more });
const me = { id: 'me', streak: 0, longest: 0, goal: 3, minutes: 3, done: false, guest: false, code: 'x', dressed: true, week: [], restores: 0, extra: 0, xp: 0, wears: [], memory: EMPTY, lost: null };

describe('what touching somebody does', () => {
  const today = (people: TodayPerson[], guest = false) => ({ people, me: { ...me, guest } });
  const kind = (one: TodayPerson, all = today([one])) => touchOf(one, all).kind;
  it('fits what they are doing', () => {
    expect(kind(person('me'))).toBe('me');
    expect(kind(person('lena'))).toBe('nudge');
    expect(kind(person('lena', { in: true, lines: [] }))).toBe('cheer');
    for (const over of [{ in: true, cheered: true }, { excuse: 'I’m on a train' }, { nudged: true }, { lines: [] }]) expect(kind(person('lena', over))).toBe('said');
    expect(kind(person('lena'), today([], true))).toBe('said');
  });
  it('goes to whoever studies, unless I sit there already', () => {
    const room = { slug: 'harbour', title: 'The Harbour' };
    const both = [person('kai', { room }), person('nora', { room })];
    expect(touchOf(both[1], today(both))).toEqual({ kind: 'join', room });
    expect(kind(both[1], today([person('me', { room }), ...both]))).toBe('said');
    expect(studyingNow([person('me'), both[0], person('lena'), both[1]]).map((group) => [group.room?.slug, group.people.map(({ id }) => id)])).toEqual([[undefined, ['me']], ['harbour', ['kai', 'nora']], [undefined, ['lena']]]);
  });
  it('says one line to several only when it fits all of them', () => {
    expect(linesFor([person('a', { lines: ['x', 'y'] }), person('b', { lines: ['y', 'z'] })])).toEqual(['y']);
    expect(linesFor([person('a', { lines: ['x'] }), person('b', { lines: ['z'] })])).toEqual([]);
    expect([inWords(0, 3), inWords(1, 3), inWords(2, 2), inWords(3, 3)]).toEqual(['Nobody’s done yet', '1 of 3 done today', 'Both done today', 'All 3 done today']);
  });
});

describe('what a card asks of whom', () => {
  const asks = (card: SocialCard, mine: boolean) => answersOf(card, { mine });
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
    const promise = { card: 'promise', id: 'p', title: '15 minutes a day', status: 'PROPOSED', days: 7, endsAt: null, sides: [] } as const;
    expect(asks({ ...promise, sides: [] }, false)).toEqual(['accept', 'not-now']);
    expect(asks({ ...promise, sides: [] }, true)).toEqual(['take-back']);
    expect(asks({ ...promise, sides: [], status: 'ACTIVE' }, false)).toEqual([]);
    expect(asks({ ...promise, sides: [], status: 'KEPT' }, true)).toEqual([]);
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
    expect(labels(chat)).toEqual(['Study together', 'Leave something', 'Promise something', 'True or nonsense']);
    expect(labels({ ...chat, kind: 'GROUP', title: 'Night owls', person: null })).toEqual(['Study together']);
  });
  it('is nothing with somebody who is no friend, in my notes, or where I cannot write', () => {
    expect(labels({ ...chat, person: { ...lena, friend: false } })).toEqual([]);
    expect(labels({ ...chat, kind: 'SAVED', person: null })).toEqual([]);
    expect(labels({ ...chat, kind: 'COHORT', person: null })).toEqual([]);
    expect(labels({ ...chat, canWrite: false })).toEqual([]);
  });
});
