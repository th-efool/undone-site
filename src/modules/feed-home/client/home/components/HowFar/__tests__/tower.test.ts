import { describe, expect, it } from 'vitest';
import { blocksOf, heightOf, huesOf } from '../Tower';
import { percent, shortName } from '../words';

describe('a tower', () => {
  it('has one block of the same height for every piece', () => {
    expect(blocksOf(0)).toEqual([]);
    expect(blocksOf(6)).toHaveLength(6);
    expect(new Set([...blocksOf(6), ...blocksOf(14)]).size).toBe(1);
  });
  it('is always taller with more, and a very busy week still fits', () => {
    for (let pieces = 1; pieces < 60; pieces += 1) expect(heightOf(pieces + 1)).toBeGreaterThan(heightOf(pieces) - 0.01);
    expect(heightOf(1000)).toBeGreaterThan(heightOf(200));
    expect(heightOf(1000)).toBeLessThan(190);
    expect(blocksOf(207).reduce((sum, tall) => sum + tall, 0)).toBeCloseTo(heightOf(207));
  });
  it('never has the colour of the two before it', () => {
    const hues = huesOf(Array.from({ length: 40 }, () => 'same'));
    hues.forEach((hue, index) => expect(hues.slice(Math.max(0, index - 2), index)).not.toContain(hue));
  });
});

describe('the words on a card', () => {
  it('has just enough of the name', () => {
    expect(['Bread at Home, From Flour to First Loaf', 'Film Club: Seeing Like a Camera', 'Linear Algebra Essentials', 'Part 1: Algebra', 'Sci-fi for beginners', 'The Complete History of Western Philosophy'].map(shortName))
      .toEqual(['Bread at Home', 'Film Club', 'Linear Algebra Essentials', 'Part 1: Algebra', 'Sci-fi for beginners', 'History of Western Philosophy']);
  });
  it('never says nothing after the first piece, or all before the last', () => {
    expect([0, 0.001, 0.5, 0.999, 1].map(percent)).toEqual([0, 1, 50, 99, 100]);
  });
});
