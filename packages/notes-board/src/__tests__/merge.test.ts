import { describe, expect, it } from 'vitest';
import { merge3, mergeHtml, mergeLines } from '../merge';

const at = (mine: string, theirs: string, base = 'a b c') => mergeLines(base.split(' '), mine.split(' ').filter(Boolean), theirs.split(' ').filter(Boolean)).join(' ');

describe('two people at the same thing', () => {
  it('keeps both where they changed different lines, and both where they wrote in the same place', () => {
    expect(at('a1 b c', 'a b c1')).toBe('a1 b c1');
    expect(at('a b c mine', 'a b c theirs')).toBe('a b c mine theirs');
    expect(at('a mine c', 'a theirs c')).toBe('a mine theirs c');
    expect(at('a b c', 'a c')).toBe('a c');
    expect(at('a c', 'a b c more')).toBe('a c more');
    expect(at('a b c same', 'a b c same')).toBe('a b c same');
  });
  it('never writes a line twice that one goes on with while the other writes beside it', () => {
    expect(at('a mine', 'a theirs b', 'a b')).toBe('a theirs mine');
    expect(at('a b2', 'a2 b', 'a b')).toBe('a2 b2');
    expect(at('a more b', 'a b2', 'a b')).toBe('a more b2');
  });
  it('loses no line that somebody wrote', () => {
    const random = ((seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647)(7);
    for (let n = 0; n < 400; n += 1) {
      const base = Array.from({ length: Math.floor(random() * 6) }, (_, i) => `l${i}`);
      const edit = (who: string) => base.flatMap((line, i) => (random() < 0.2 ? [] : random() < 0.3 ? [line, `${who}${i}`] : random() < 0.2 ? [`${who}${i}`] : [line])).concat(random() < 0.3 ? [`${who}end`] : []);
      const [mine, theirs] = [edit('m'), edit('t')];
      const both = mergeLines(base, mine, theirs);
      for (const line of [...mine, ...theirs]) if (/^[mt]/.test(line)) expect(both).toContain(line);
      expect(new Set(both).size).toBe(both.length);
    }
  });
  it('merges a note by its blocks', () => {
    expect(mergeHtml('<div>One</div><div>Two</div>', '<div>One!</div><div>Two</div>', '<div>One</div><div>Two</div><ul><li>Three</li></ul>')).toBe('<div>One!</div><div>Two</div><ul><li>Three</li></ul>');
  });
  it('takes moving from one and colour from the other, and mine where only one can be right', () => {
    const base = { id: 'n', x: 0, hue: 1, lock: true, list: [{ id: 'p', n: 1 }, { id: 'q', n: 1 }] };
    expect(merge3(base, { ...base, x: 50 }, { ...base, hue: 3 })).toEqual({ ...base, x: 50, hue: 3 });
    expect(merge3(base, { ...base, x: 50 }, { ...base, x: 70 }).x).toBe(50);
    const { lock: _, ...unlocked } = base;
    expect(merge3<object>(base, unlocked, { ...base, x: 1 })).toEqual({ ...unlocked, x: 1 });
    expect(merge3(base, { ...base, list: [{ id: 'p', n: 2 }, { id: 'q', n: 1 }] }, { ...base, list: [{ id: 'p', n: 1 }, { id: 'z', n: 9 }] }).list).toEqual([{ id: 'p', n: 2 }, { id: 'z', n: 9 }]);
  });
});
