import { describe, expect, it } from 'vitest';
import { ANCHORS } from '../creature/Wear';
import { EARNED, GRADES, berriesOf, gradeOf, mondayOf, nextGrade, wearsOf, xpOfDay } from '../grades';
import { SHAPES, WEARS } from '../look';

const day = (pieces: number, seconds: number, done: boolean) => ({ pieces, seconds, done });
describe('grades', () => {
  it('are worth what a day was, up to six pieces', () => {
    expect([xpOfDay(day(0, 0, true), true), xpOfDay(day(3, 900, true), false), xpOfDay(day(2, 2400, false), true), xpOfDay(day(40, 0, true), false)]).toEqual([20, 13, 6, 16]);
    for (const early of [true, false]) for (let pieces = 0; pieces < 9; pieces++) expect(xpOfDay(day(pieces + 1, 0, pieces >= 3), early)).toBeGreaterThanOrEqual(xpOfDay(day(pieces, 0, pieces >= 3), early));
  });
  it('begin where they say and end at seven', () => {
    expect(GRADES.map(({ from }) => gradeOf(from))).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect([49, 50, 9499, 1e6].map(gradeOf)).toEqual([1, 2, 6, 7]);
    expect(nextGrade(150)).toEqual({ grade: 3, left: 100, share: 0.5 });
    expect([nextGrade(9500), berriesOf(9500), berriesOf(12_000), berriesOf(1e6)]).toEqual([null, 0, 1, 12]);
    expect([mondayOf('2026-12-28'), mondayOf('2026-12-30'), mondayOf('2027-01-03'), mondayOf('2023-12-31')]).toEqual(['2026-12-28', '2026-12-28', '2026-12-28', '2023-12-25']);
  });
  it('bring things to wear, and friends bring others', () => {
    const none = { bracelet: false, evenings: false, promise: false };
    expect(wearsOf(1, none)).toEqual([]);
    expect(wearsOf(4, none)).toEqual(['glasses', 'bobble', 'cap', 'phones']);
    expect(wearsOf(1, { ...none, bracelet: true })).toEqual(['ribbon']);
    expect(Object.keys(EARNED).sort()).toEqual([...WEARS].sort());
    expect(Object.keys(ANCHORS).sort()).toEqual([...SHAPES].sort());
  });
});
