import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FeedItem, Today, TodayFriend, TodayPerson } from '../../cards';
import { BEADS } from '../../bracelet';
import { GAP, after, pick, type Moment, type Scene } from '../engine';
import { EMPTY, memoryFrom, merge, readMemory, type Memory } from '../memory';
import { KINDS } from '../registry';

const now = Date.parse('2026-12-30T15:00:00Z');
const today = '2026-12-30';
const HOUR = 3_600_000;
beforeAll(() => { vi.useFakeTimers({ now, toFake: ['Date'] }); });
afterAll(() => { vi.useRealTimers(); });
const look = { shape: 'bean', color: 'teal' } as const;
const rank = { grade: 3, berries: 0 } as const;
const beads = (count: number) => ({ beads: Array.from({ length: count }, () => ({ day: today, kind: 'dot' as const })), closed: [], finished: 0, word: 'HI' });
const base = (id: string) => ({ id, name: id === 'me' ? 'Tom' : id, username: id, image: null, look, rank, in: false, room: null, away: null, nudged: false, cheered: false, lines: [] });
const person = (id: string, more: Partial<TodayPerson> = {}): TodayPerson => ({ ...base(id), streak: 0, inAt: null, here: false, line: '', excuse: null, bracelet: beads(3), ...more });
const friend = (id: string, more: Partial<TodayFriend> = {}): TodayFriend => ({ ...base(id), state: 'none', private: false, shared: 0, ...more });
const calm: Memory = { ...EMPTY, grade: 3 };
const data = (more: Partial<Today> = {}, me: Partial<Today['me']> = {}): Today => ({
  people: [person('me', { bracelet: null }), person('Maya')], friends: [], groups: [], presents: [], promises: [], toMe: [], badges: [],
  me: { id: 'me', streak: 0, longest: 0, goal: 3, minutes: 3, done: false, guest: false, code: 'c', week: [], dressed: true, restores: 0, extra: 0, xp: 300, wears: ['cap'], memory: calm, lost: null, ...me }, ...more,
});
const scene = (more: Partial<Today> = {}, over: Partial<Omit<Scene, 'data'>> = {}, me: Partial<Today['me']> = {}): Scene =>
  ({ data: data(more, me), feed: [], memory: calm, now, today, hour: 15, monday: false, canPush: false, visit: { full: false, banner: false, for: 60_000 }, ...over });
const asking = { friends: [friend('Lena', { state: 'asking' }), friend('Kai', { away: 9, lines: ['Hi'] })] };
const party = (id: string, kind: string, n: number): FeedItem => ({ id: `${id}:${today}`, person: { id, name: id, username: null, image: null }, look, at: new Date(now).toISOString(), words: ['did it'], what: [{ kind, n }], cheer: 'yes' });

describe('what the page brings up', () => {
  it('is nothing when there is nothing, too early, or for a guest', () => {
    expect(pick(scene())).toBeNull();
    expect(pick(scene(asking, { visit: { full: false, banner: false, for: 500 } }))).toBeNull();
    expect(pick(scene(asking, {}, { guest: true }))?.id).toBe('guest-sign-up');
  });
  it('puts a person first, and says the same thing when asked twice', () => {
    const first = pick(scene(asking));
    expect(first).toMatchObject({ id: 'partner-ask', key: 'partner-ask:Lena', slot: 'full' });
    expect(pick(scene(asking))).toEqual(first);
  });
  it('waits before it asks for something, but not to celebrate', () => {
    const early = { visit: { full: false, banner: false, for: 2000 } };
    expect(pick(scene({ friends: [asking.friends[1]] }, early))).toBeNull();
    expect(pick(scene({}, { ...early, memory: { ...calm, grade: 2 } }))?.id).toBe('grade-up');
  });
  it('becomes a line when a paper would be too much', () => {
    const slot = (memory: Partial<Memory>, visit = { full: false, banner: false, for: 60_000 }) => pick(scene(asking, { memory: { ...calm, ...memory }, visit }))?.slot;
    expect(slot({ full: now - GAP + 1 })).toBe('banner');
    expect(slot({ full: now - GAP })).toBe('full');
    expect(slot({ full: now - 10 * HOUR, noes: 2 })).toBe('banner');
    expect(slot({ full: now - 21 * HOUR, noes: 2 })).toBe('full');
    expect(slot({ full: now - 5 * HOUR, day: today, fulls: 3 })).toBe('banner');
    expect(slot({}, { full: true, banner: true, for: 60_000 })).toBeUndefined();
  });
  it('keeps quiet about what was sent away, longer each time, and learns what they like', () => {
    const missing = { friends: [asking.friends[1]] };
    const shown = pick(scene(missing))!;
    expect(shown.id).toBe('missing');
    const closed = after(after(calm, shown, 'shown', now, today), shown, 'closed', now, today);
    expect(closed).toMatchObject({ noes: 1, fulls: 1, said: { missing: { no: 1 } }, taste: { friends: [0, 1] } });
    const later = (days: number, memory: Memory) => pick(scene(missing, { memory, now: now + days * 24 * HOUR }), KINDS.filter(({ id }) => id === 'missing'))?.id;
    expect([later(1, closed), later(2, closed)]).toEqual([undefined, 'missing']);
    const again = after(closed, shown, 'closed', now, today);
    expect([later(4, again), later(5, again)]).toEqual([undefined, 'missing']);
    const took = after(closed, shown, 'took', now, today);
    expect(took).toMatchObject({ noes: 0, said: { missing: { no: 0, yes: 1 } } });
    expect([later(6, took), later(7, took)]).toEqual([undefined, 'missing']);
  });
  it('celebrates what friends did, several at once, and each only once', () => {
    const feed = [party('Maya', 'GRADE', 5), party('Kai', 'STREAK', 7), party('Lena', 'FINISHED', 0)];
    const both = pick(scene({}, { feed }))!;
    expect(both.list?.map(({ name }) => name)).toEqual(['Maya', 'Lena']);
    expect(both.main.deed).toMatchObject({ do: 'act', actions: [{ action: 'cheer', userId: 'Maya' }, { action: 'cheer', userId: 'Lena' }] });
    expect(pick(scene({}, { feed, memory: after(calm, both, 'shown', now, today) }))).toBeNull();
    expect(pick(scene({}, { feed: [party('Kai', 'STREAK', 7)] }))).toBeNull();
    expect(pick(scene({}, { feed: [feed[0]], memory: after(calm, pick(scene({}, { feed: [feed[0]] }))!, 'shown', now, today) }))).toBeNull();
  });
  it('tells of my grade once, on whatever device', () => {
    const up = pick(scene({}, { memory: { ...calm, grade: 1 } }))!;
    expect(up).toMatchObject({ id: 'grade-up', prop: { grade: 3 }, main: { label: 'Wear it', deed: { actions: [{ look: { wear: 'cap' } }] } } });
    expect(after({ ...calm, grade: 1 }, up, 'shown', now, today).grade).toBe(3);
    expect(pick(scene({}, { memory: { ...calm, grade: 0 } }))?.id).toBe('grade-start');
  });
  it('says less when asked to', () => {
    const rare = { ...calm, rare: { on: true, at: 1 } };
    expect(pick(scene({ friends: [asking.friends[1]] }, { memory: rare }))).toBeNull();
    expect(pick(scene(asking, { memory: rare }))?.id).toBe('partner-ask');
  });
});

/** Everything there is, all at once. */
const all = scene({
  people: [person('me', { bracelet: null }), person('Bartholomews', { bracelet: beads(BEADS), away: 9, lines: ['Hi'] }), person('Maximilianus', { bracelet: { ...beads(BEADS - 1), word: '' }, lines: ['Hi'] })],
  friends: [friend('Christophers', { state: 'asking' })],
  presents: [{ id: 'g', from: { id: 'x', name: 'Bartholomews' } }], badges: [{ key: 'before-the-kettle', tier: 1 }],
  promises: (['asked', 'active', 'kept'] as const).map((state) => ({ id: state, with: { id: 'x', name: 'Bartholomews' }, title: '15 minutes a day, this week', state, toGo: 2, daysLeft: 2, mineToday: false })),
  toMe: (['NUDGE', 'CHEER'] as const).map((kind) => ({ id: kind, from: { id: 'x', name: 'Bartholomews' }, kind, line: 'Hey', answered: false, at: new Date(now).toISOString() })),
}, { memory: { ...calm, grade: 2 }, canPush: true, monday: true, feed: ['GRADE', 'STREAK', 'WON_BACK', 'BRACELET', 'FINISHED'].map((kind) => party('Bartholomews', kind, kind === 'GRADE' ? 6 : 50)) }, { lost: { streak: 41, piecesLeft: 5, covered: false, gems: null } });

describe('the words', () => {
  const scenes = [all, { ...all, feed: all.feed.slice(1, 2) }, { ...all, feed: [] , memory: { ...calm, grade: 0 as const } }, scene({ people: [person('me')] }), scene({ people: [person('me')], friends: [friend('Kai')] }), { ...all, data: data({}, { done: true, streak: 30 }) }];
  const found = scenes.flatMap((one) => KINDS.map((kind) => ({ kind, found: kind.find(one) })));
  it('covers every kind there is', () => expect([...new Set(found.filter(({ found: list }) => list.length).map(({ kind }) => kind.id))].sort()).toEqual(KINDS.map(({ id }) => id).filter((id) => id !== 'our-week').sort()));
  it('stay short, calm and without a course in them', () => {
    for (const { kind, found: list } of found) for (const { say, main } of list) for (const [title, body = ''] of say) {
      expect(title.length, `${kind.id}: ${title}`).toBeLessThanOrEqual(56);
      expect(`${title} ${body} ${main.label}`).not.toMatch(/!|undefined|null|NaN|don’t lose|last chance/i);
    }
  });
  it('are not the same twice in a row', () => {
    let memory: Memory = calm;
    let before: Moment | null = null;
    for (let day = 0; day < 40; day += 8) {
      const next = pick(scene({ friends: [friend('Kai', { away: 9, lines: ['Hi'] })] }, { memory, now: now + day * 24 * HOUR, today: `2026-12-${String(1 + day / 8).padStart(2, '0')}` }), KINDS.filter(({ id }) => id === 'missing'))!;
      expect(next.w).not.toBe(before?.w);
      memory = after(after(memory, next, 'shown', now + day * 24 * HOUR, today), next, 'took', now + day * 24 * HOUR, today);
      before = next;
    }
  });
});

describe('the memory', () => {
  const a = readMemory({ ...calm, full: now, noes: 2, day: today, fulls: 1, said: { x: { at: now, no: 1, w: 0 }, y: { at: now - 5, no: 0, w: 1 } }, taste: { party: [3, 1] }, rare: { on: true, at: 5 } }, now);
  const b = readMemory({ ...calm, full: now - 1, noes: 0, day: '2026-12-29', fulls: 3, said: { x: { at: now - 1, no: 4, w: 2 }, z: { at: now - 9, no: 0, w: 0 } }, taste: { party: [1, 4] }, grade: 5 }, now);
  it('comes out the same in any order, and as often as you like', () => {
    expect(merge(a, b)).toEqual(merge(b, a));
    expect(merge(a, a)).toEqual(a);
    expect(merge(merge(a, b), b)).toEqual(merge(a, b));
    expect(merge(a, b)).toMatchObject({ grade: 5, noes: 2, fulls: 1, said: { x: { no: 1 } }, taste: { party: [3, 4] }, rare: { on: true } });
  });
  it('is never more than a memory', () => {
    for (const nonsense of [null, 'x', 7, [], { said: 'no', full: 'x' }, { partner: { on: '2026-01-01', times: 2 } }]) expect(readMemory(nonsense)).toEqual(EMPTY);
    expect(memoryFrom('{broken')).toEqual(EMPTY);
    expect(readMemory({ full: now * 9, said: { ok: { at: now * 9 }, '<b>': { at: now }, old: { at: 1 } } }, now)).toMatchObject({ full: now, said: { ok: { at: now, no: 0, w: 0 } } });
    expect(Object.keys(readMemory({ said: Object.fromEntries(Array.from({ length: 500 }, (_, index) => [`k${index}`, { at: now - index }])) }, now).said)).toHaveLength(60);
  });
});
