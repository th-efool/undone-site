import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BEADS, beadsOf, cleanWord, wear, type Bead } from '../bracelet';
import { COLOUR_NAMES, COMPANY, SHAPES, readLook, thingOf } from '../look';
import { duePrompt, partnerState, promptShown, readPrompts, type Prompts } from '../partners';
import { addDays } from '../rules';
import { belongs, headline } from '../stage';

const today = '2026-12-23';

describe('what the stage says', () => {
  const one = (id: string, up = true, room: unknown = null) => ({ id, name: id, in: up, room });
  const says = (...people: ReturnType<typeof one>[]) => headline(people, 'me').join(' ');
  it('names whoever matters', () => {
    expect(says(one('me'))).toBe('It’s quiet in here');
    expect(says(one('me'), one('Ann'))).toBe('You and Ann both did today');
    expect(says(one('me'), one('Ann'), one('Bo'))).toBe('Everybody did today');
    expect(says(one('me'), one('Ann'), one('Bo', false))).toBe('Everybody’s up but Bo');
    expect(says(one('me', false), one('Ann'), one('Bo'))).toBe('Everybody’s up but you');
    expect(says(one('me', false), one('Ann', false))).toBe('Nobody’s up yet');
    expect(says(one('me', false), one('Ann'), one('Bo', false))).toBe('Ann is up');
    expect(says(one('me', false, 'x'), one('Ann', false, 'x'))).toBe('You and Ann are studying');
  });
  it('counts a friend for a few quiet days, for the badges', () => {
    expect(belongs(today, ['2026-12-18'], '2026-01-01')).toBe(true);
    expect(belongs(today, ['2026-12-17'], '2026-01-01')).toBe(false);
    expect(belongs(today, [], '2026-12-21')).toBe(true);
    expect(belongs('2026-12-20', ['2026-12-20'], '2026-12-21')).toBe(false);
  });
});

describe('a creature', () => {
  it('is always one that exists, also after an outfit or nonsense was saved', () => {
    const own = readLook(null, 'u1');
    expect(readLook({ face: 'bun', outfit: 'coat' }, 'u1')).toEqual(own);
    expect(readLook({ shape: 'dragon', color: 'teal' }, 'u1')).toEqual({ ...own, color: 'teal' });
    const all = Array.from({ length: 300 }, (_, index) => readLook(null, `cmb${index * 7919}xy`));
    expect([new Set(all.map(({ shape }) => shape)).size, new Set(all.map(({ color }) => color)).size]).toEqual([SHAPES.length, COLOUR_NAMES.length]);
  });
  it('has a drawing for everything friends leave each other', () => {
    expect([...COMPANY, 'flowers' as const].map(thingOf).filter((path) => !existsSync(join(process.cwd(), 'public', path)))).toEqual([]);
  });
});

describe('a bracelet', () => {
  it('has one bead a day, and the best of the day decides which', () => {
    const cheers = [{ day: '2026-12-01', by: 'me' as const }, { day: '2026-12-02', by: 'them' as const }, { day: '2026-12-09', by: 'me' as const }];
    expect(beadsOf({ both: ['2026-12-03', '2026-12-01', '2026-12-02', '2026-12-04'], evenings: ['2026-12-02', '2026-12-05'], promises: ['2026-12-04'], cheers })).toEqual([
      { day: '2026-12-01', kind: 'flower', by: 'me' }, { day: '2026-12-02', kind: 'star' }, { day: '2026-12-03', kind: 'dot' }, { day: '2026-12-04', kind: 'heart' }, { day: '2026-12-05', kind: 'star' },
    ]);
  });
  it('closes when it is full, stays on that day, and the next one begins', () => {
    const many = (count: number): Bead[] => Array.from({ length: count }, (_, index) => ({ day: addDays(today, index - count + 1), kind: 'dot' }));
    expect(wear(many(BEADS - 1), 'CHAI', today)).toMatchObject({ finished: 0, word: 'CHAI', closed: [] });
    expect(wear(many(BEADS), null, today)).toMatchObject({ finished: 0, beads: { length: BEADS } });
    expect(wear(many(BEADS), null, addDays(today, 1))).toMatchObject({ finished: 1, beads: [], closed: [{ length: BEADS }] });
    expect(wear(many(BEADS * 9 + 2), null, today)).toMatchObject({ finished: 9, beads: { length: 2 }, closed: { length: 6 } });
  });
  it('takes a short word in capitals', () => {
    expect(['chai time!', 'é ü 🙂 7', '<b>'].map(cleanWord)).toEqual(['CHAITIME', 'ÉÜ7', 'B']);
  });
});

describe('partners', () => {
  const row = (partnerById: string | null = null, partnerNoId: string | null = null, partnerAt: Date | null = null) => ({ partnerById, partnerNoId, partnerAt });
  it('looks the same to whoever asked, whether they wait or got a no', () => {
    expect(partnerState(row(), 'me')).toBe('none');
    expect(partnerState(row('me'), 'me')).toBe('asked');
    expect(partnerState(row('me', 'them'), 'me')).toBe('asked');
    expect(partnerState(row('me', 'them'), 'them')).toBe('none');
    expect(partnerState(row('me'), 'them')).toBe('asking');
    expect(partnerState(row('me', null, new Date()), 'them')).toBe('partner');
  });
  it('are asked about rarely, less each time, and never twice on one day', () => {
    const both = { partner: true, missing: true };
    expect(duePrompt({}, today, both)).toBe('partner');
    expect(duePrompt({}, today, { partner: false, missing: false })).toBeNull();
    const once = promptShown({}, 'partner', today);
    expect(duePrompt(once, today, both)).toBeNull();
    expect(duePrompt(once, addDays(today, 1), both)).toBe('missing');
    expect([2, 3].map((days) => duePrompt(once, addDays(today, days), { partner: true, missing: false }))).toEqual([null, 'partner']);
    const twice: Prompts = promptShown(once, 'partner', addDays(today, 3));
    expect([9, 10].map((days) => duePrompt(twice, addDays(today, days), { partner: true, missing: false }))).toEqual([null, 'partner']);
    expect(promptShown(once, 'partner', today, true)).toEqual({ partner: { on: today, times: 0 } });
    expect(readPrompts({ partner: { on: 3 }, other: 1 })).toEqual({});
  });
});
