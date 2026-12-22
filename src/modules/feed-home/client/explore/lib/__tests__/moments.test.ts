import { describe, expect, it } from 'vitest';
import { shuffleBites } from '../moments';

const bite = (cohortId: string, start: number) => ({ cohortId, cohort: cohortId, title: `${cohortId}${start}`, video: 'aircAruvnKk', start, end: start + 60, season: 1, lesson: 1, chunk: 1, chunks: 1 });
const bites = ['a', 'b', 'c'].flatMap((id) => [0, 60, 120, 180].map((start) => bite(id, start)));
const titles = (seed: number) => shuffleBites(bites, seed).map((b) => b.title);

describe('shuffleBites', () => {
  it('keeps every moment, changes the order, and never plays one cohort twice in a row', () => {
    expect(titles(1)).toEqual(titles(1));
    expect(titles(1)).not.toEqual(titles(2));
    for (let seed = 0; seed < 200; seed += 1) {
      const order = shuffleBites(bites, seed);
      expect(new Set(order).size).toBe(bites.length);
      expect(order.some((b, i) => i > 0 && b.cohortId === order[i - 1].cohortId)).toBe(false);
    }
  });

  it('fills the wall with five different cohorts on arrival, when there are five', () => {
    const many = ['a', 'b', 'c', 'd', 'e'].flatMap((id) => [0, 60, 120, 180].map((start) => bite(id, start)));
    for (let seed = 0; seed < 200; seed += 1) {
      const order = shuffleBites(many, seed);
      expect(new Set([-2, -1, 0, 1, 2].map((i) => order.at(i)!.cohortId)).size).toBe(5);
    }
  });

  it('copes with a single cohort and with none', () => {
    expect(shuffleBites(bites.slice(0, 4), 3)).toHaveLength(4);
    expect(shuffleBites([], 3)).toEqual([]);
  });
});
