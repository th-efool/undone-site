import { describe, expect, it } from 'vitest';
import type { SocialCard, TodayPerson } from '../cards';
import { answersOf, isCard } from '../cards-ui/answers';
import { keepTreat } from '../cards-ui/sheets';
import { socialAttachItems } from '../cards-ui/SocialAttach';
import type { Look } from '../look';
import { lineOf, oneThing, studyingNow } from '../today/who';

const look: Look = { face: 'bun', outfit: 'coat', company: null, place: 'quay' };
const person = (id: string, more: Partial<TodayPerson> = {}): TodayPerson => ({ id, name: id, username: id, image: null, look, streak: 0, in: false, inAt: null, here: false, line: 'not yet', excuse: null, nudged: false, cheered: false, lines: ['Hey'], room: null, ...more });
const me = { id: 'me', streak: 0, longest: 0, goal: 3, left: 3, done: false, guest: false, code: 'x', dressed: true, owned: [], own: look, week: [], pickedBy: null, restores: 0, extra: 0, lost: null };

describe('the one thing to do about somebody', () => {
  const today = (people: TodayPerson[], guest = false) => ({ people, me: { ...me, guest } });
  const kind = (one: TodayPerson, all = today([one])) => oneThing(one, all)?.kind;
  it('fits what they are doing', () => {
    expect(kind(person('me'))).toBe('get-in');
    expect(kind(person('me', { in: true }))).toBe('dress');
    expect(kind(person('lena'))).toBe('nudge');
    expect(kind(person('lena', { in: true }))).toBe('cheer');
    expect(oneThing(person('lena', { in: true, cheered: true }), today([]))).toEqual({ kind: 'said', text: 'Flowers sent' });
    expect(oneThing(person('lena', { excuse: 'I’m on a train' }), today([]))).toEqual({ kind: 'said', text: 'Excused' });
  });
  it('offers one way in for everybody in the same room, and none when I sit there too', () => {
    const room = { slug: 'harbour', title: 'The Harbour' };
    const both = [person('kai', { room, line: 'studying in The Harbour' }), person('nora', { room })];
    expect(oneThing(both[0], today(both))).toEqual({ kind: 'join', room, many: true });
    expect(oneThing(both[1], today(both))).toBeNull();
    expect(oneThing(both[0], today([...both, person('me', { room })]))).toBeNull();
    expect(studyingNow(today([person('lena'), ...both]))).toEqual([{ room, from: 1, to: 2, names: 'kai and nora' }]);
    expect(lineOf(both[0])).toBe('studying in The Harbour');
  });
});

describe('what a card asks of whom', () => {
  const asks = (card: SocialCard, mine: boolean) => answersOf(card, { mine, meId: 'me' });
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
  it('lets me dress them while a kept promise says so', () => {
    keepTreat('lena', 'p', true);
    expect(labels(chat)).toContain('Dress them');
    keepTreat('lena', 'p', false);
    expect(labels(chat)).not.toContain('Dress them');
  });
});
