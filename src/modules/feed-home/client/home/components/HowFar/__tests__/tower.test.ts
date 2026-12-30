import { describe, expect, it } from 'vitest';
import { blocksOf, heightOf } from '../Tower';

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
});
