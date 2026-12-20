import { describe, expect, it } from 'vitest';
import { shelfNotes } from '../components/SeasonShelves';

const season = (key: string, n: number) => ({ key, title: key, lessons: Array.from({ length: n }, (_, i) => ({ id: `${key}${i}`, title: `${key}${i}` })) });

describe('shelfNotes', () => {
  it('pins a single note to the only season, with its real count', () => {
    expect([...shelfNotes([season('a', 4)])]).toEqual([[0, 'then it adapts as you learn']]);
  });
  it('puts the length note on the fullest shelf and the adapts note on the last', () => {
    expect(Object.fromEntries(shelfNotes([season('a', 4), season('b', 30), season('c', 5), season('d', 11)]))).toEqual({
      1: '60–240 sec each',
      3: 'then it adapts as you learn',
    });
  });
  it('never stacks two notes on one season when the last is the fullest', () => {
    expect(shelfNotes([season('a', 2), season('b', 9)]).size).toBe(2);
  });
  it('has no notes without seasons', () => {
    expect(shelfNotes([]).size).toBe(0);
  });
});
