import { describe, expect, it } from 'vitest';
import type { ChatPerson } from '../../../shared/chat';
import { linkFacts, linkOver, muteUntil, quickTimes, timeProblem } from '../dialogs/choices';
import { NEW_POLL, dropOption, pollBody, pollProblem, setQuiz, writeOption } from '../dialogs/pollRules';
import { move, sortOut } from '../dialogs/sorting';
import { day, fits, friendsOf, names } from '../does';
import { findEmoji } from '../emoji/emoji';
import type { ChatState } from '../store';
import { FLAT, hold, zoomTo } from '../viewer/zoom';

const write = (...answers: string[]) => answers.reduce((draft, answer, index) => writeOption(draft, index, answer), { ...NEW_POLL, question: 'Where?' });

describe('polls', () => {
  it('always has one empty answer to write in, up to ten', () => {
    expect(write('a').options).toEqual(['a', '']);
    expect(write('a', 'b').options).toEqual(['a', 'b', '']);
    expect(write(...'abcdefghij').options).toHaveLength(10);
  });
  it('says what is missing', () => {
    expect(pollProblem(NEW_POLL)).toBe('Ask something first.');
    expect(pollProblem(write('a'))).toBe('It needs two answers.');
    expect(pollProblem(write('a', ' A '))).toBe('Two answers are the same.');
    expect(pollProblem(write('a', 'b'))).toBeNull();
    expect(pollProblem(setQuiz(write('a', 'b'), true))).toBe('Tick the right answer.');
  });
  it('keeps the right answer right when others go', () => {
    const quiz = { ...setQuiz({ ...write('a', 'b', 'c'), many: true }, true), right: 2, why: ' because ' };
    expect(quiz.many).toBe(false);
    expect(dropOption(quiz, 0)).toMatchObject({ options: ['b', 'c', ''], right: 1 });
    expect(dropOption(quiz, 2).right).toBeNull();
    expect(pollBody({ ...quiz, options: ['a', '', 'c', ''] })).toMatchObject({ options: ['a', 'c'], quiz: { right: 1, why: 'because' } });
  });
});

describe('links, quiet and later', () => {
  const link = { code: 'x', expiresAt: null, maxUses: null, uses: 0, approval: false };
  it('knows when a link is over', () => {
    const now = Date.now();
    expect(linkOver(link)).toBe(false);
    expect(linkOver({ ...link, maxUses: 1, uses: 1 })).toBe(true);
    expect(linkOver({ ...link, expiresAt: new Date(now - 1).toISOString() }, now)).toBe(true);
    expect(linkFacts({ ...link, maxUses: 10, uses: 2, approval: true })).toBe('Works until you end it. 2 of 10 came in. You say yes first.');
  });
  it('mutes until a time, or for good', () => {
    expect(muteUntil(8, 0)).toBe('1970-01-01T08:00:00.000Z');
    expect(muteUntil(null)).toBe('forever');
  });
  it('offers tonight only while there is one', () => {
    const values = (hours: number) => quickTimes(new Date(2026, 11, 25, hours)).map(({ value }) => value);
    expect(values(10)).toEqual(['hour', 'tonight', 'tomorrow']);
    expect(values(21)).toEqual(['hour', 'tomorrow']);
  });
  it('refuses times that are over, too far or not there', () => {
    expect(timeProblem(new Date(0))).toMatch(/already over/);
    expect(timeProblem(new Date(Date.now() + 400 * 86_400_000))).toMatch(/A year/);
    expect(timeProblem(new Date('nothing'))).toBe('Pick a day and a time.');
    expect(timeProblem(new Date(Date.now() + 3_600_000))).toBeNull();
  });
});

describe('files', () => {
  const file = (name: string, size: number) => { const one = new File(['x'], name); Object.defineProperty(one, 'size', { value: size }); return one; };
  it('leaves out what is too large or too many and says which', () => {
    const { fit, problem } = sortOut([file('a.jpg', 10), file('film.mp4', 60_000_000)], 0);
    expect(fit.map(({ name }) => name)).toEqual(['a.jpg']);
    expect(problem).toBe('film.mp4 is 60 MB. 25 MB is the most.');
    expect(sortOut(Array.from({ length: 4 }, (_, index) => file(`${index}`, 5)), 8)).toMatchObject({ fit: { length: 2 }, problem: 'Only 10 go at a time.' });
  });
  it('moves one and leaves the rest in order', () => {
    expect(move(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(move(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
  });
});

describe('people', () => {
  const person = (id: string, more = {}): ChatPerson => ({ id, name: id, fullName: id, username: id, image: null, ...more });
  it('puts friends I talked to last first, without the blocked', () => {
    const chat = (id: string, movedAt: string, friend = true, blocked = false) => ({ id, movedAt, person: { ...person(id), friend, blocked } });
    const state = { chats: { a: chat('kai', '1'), b: chat('lena', '2'), c: chat('tom', '3', false), d: chat('sam', '4', true, true) }, fresh: [{ person: person('nora') }, { person: person('kai') }] } as unknown as ChatState;
    expect(friendsOf(state).map(({ id }) => id)).toEqual(['lena', 'kai', 'nora']);
  });
  it('finds by the beginning of any word, whatever the accents', () => {
    expect(fits('ine', 'Inês Duarte', 'ines')).toBe(true);
    expect(fits('dua in', 'Inês Duarte', null)).toBe(true);
    expect(fits('uarte', 'Inês Duarte', 'ines')).toBe(false);
  });
  it('names a few and counts the rest', () => {
    const list = ['Kai', 'Nora', 'Tom', 'Sam'].map((name) => ({ name }));
    expect(names(list.slice(0, 1))).toBe('Kai');
    expect(names(list.slice(0, 3))).toBe('Kai, Nora and Tom');
    expect(names(list)).toBe('Kai, Nora and 2 more');
  });
  it('says days the way people do', () => {
    const now = new Date(2026, 11, 25, 23, 50);
    expect(day(new Date(2026, 11, 26, 0, 10).toISOString(), now)).toBe('tomorrow');
    expect(day(new Date(2027, 0, 3).toISOString(), now)).toBe('3 January 2027');
  });
});

describe('emoji', () => {
  it('finds by what people call it, the best name first', () => {
    expect(findEmoji('goose')[0].emoji).toBe('🪿');
    expect(findEmoji('fire')[0].emoji).toBe('🔥');
    expect(findEmoji(':thumbs_up')[0].emoji).toBe('👍');
    expect(findEmoji('hea').length).toBeGreaterThan(5);
    expect(findEmoji('hea', 4)).toHaveLength(4);
    expect(findEmoji('')).toEqual([]);
    expect(findEmoji('zzzzqq')).toEqual([]);
  });
});

describe('zoom', () => {
  it('keeps what is under the finger where it is', () => {
    const view = zoomTo(FLAT, 2, { x: 100, y: 50 });
    expect(view).toEqual({ scale: 2, x: -100, y: -50 });
    expect(zoomTo(view, 1, { x: 100, y: 50 })).toMatchObject({ scale: 1, x: 0, y: 0 });
  });
  it('never loses the photo off the screen', () => {
    expect(hold({ scale: 2, x: 900, y: 900 }, { width: 600, height: 300 }, { width: 1000, height: 800 })).toEqual({ scale: 2, x: 100, y: 0 });
    expect(hold({ scale: 1, x: 50, y: 50 }, { width: 10, height: 10 }, { width: 10, height: 10 })).toEqual(FLAT);
  });
});
