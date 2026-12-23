import { describe, expect, it } from 'vitest';
import { COMING, STARTED, THINGS, pileAt } from '../pile';

describe('the pile in the sky', () => {
  it('joins only stars that exist, and leaves none on its own', () => {
    for (const { stars, lines } of THINGS) {
      const joined = new Set(lines.flat());
      expect([...joined].every((star) => star < stars.length)).toBe(true);
      expect(joined.size).toBe(stars.length);
    }
  });

  it('starts with every thing barely begun and ends with all of them done', () => {
    expect(pileAt(0)).toEqual({ lit: THINGS.map(() => STARTED), part: 'pile' });
    expect(pileAt(1)).toEqual({ lit: THINGS.map(({ stars }) => stars.length), part: 'done' });
  });

  it('finishes one thing before going on to the next', () => {
    const times = COMING.map(({ at }) => at);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });
});
