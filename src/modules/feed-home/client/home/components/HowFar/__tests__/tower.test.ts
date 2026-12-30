import { describe, expect, it } from 'vitest';
import { blocksOf, heightOf, huesOf } from '../Tower';
import { shortly, timeOf } from '../words';

describe('a tower', () => {
  it('has one block of the same height for every piece', () => {
    expect(blocksOf(0)).toEqual([]);
    expect(blocksOf(6)).toHaveLength(6);
    expect(new Set([...blocksOf(6), ...blocksOf(14)]).size).toBe(1);
  });
  it('is always taller with more, and a thousand still fit', () => {
    for (let pieces = 1; pieces < 60; pieces += 1) expect(heightOf(pieces + 1)).toBeGreaterThan(heightOf(pieces) - 0.01);
    expect(heightOf(1000)).toBeGreaterThan(heightOf(200));
    expect(heightOf(1000)).toBeLessThan(290);
    expect(blocksOf(207).reduce((sum, tall) => sum + tall, 0)).toBeCloseTo(heightOf(207));
  });
  it('never has the colour of the two before it', () => {
    const hues = huesOf(Array.from({ length: 40 }, () => 'same'));
    hues.forEach((hue, index) => expect(hues.slice(Math.max(0, index - 2), index)).not.toContain(hue));
  });
});

describe('the words on a card', () => {
  it('are short', () => {
    const now = new Date(2026, 11, 30, 12);
    expect(shortly(new Date(2026, 11, 30, 8).toISOString(), now)).toBe('today');
    expect(shortly(new Date(2026, 11, 27, 8).toISOString(), now)).toBe('Sun');
    expect(shortly(new Date(2026, 11, 12, 8).toISOString(), now)).toBe('12 Dec');
    expect([timeOf(20), timeOf(2820), timeOf(3600), timeOf(4320)]).toEqual(['1 min', '47 min', '1h', '1h 12m']);
  });
});
