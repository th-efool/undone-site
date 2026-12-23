import { describe, expect, it } from 'vitest';
import { BITS, LAST, LECTURE, LINES, PARTS, READY, REEL, ROWS, TIMES, clockAt, hallAt, partOf } from '../hall';

const seats = ROWS.flat();
const here = (beat: number) => { const { gone, back } = hallAt(beat); return seats.filter(({ rank }) => !(rank < gone && rank >= back)).length; };

describe('one lecture, shown twice', () => {
  it('starts full, empties before it gets good, and is full again to the end', () => {
    const [full, leaving, empty, ...undone] = READY.map(here);
    expect(full).toBe(seats.length);
    expect(leaving).toBeGreaterThan(seats.length * 0.4);
    expect(leaving).toBeLessThan(seats.length * 0.9);
    expect(empty).toBe(0);
    undone.forEach((count) => expect(count).toBe(seats.length));
    // Nobody is left to see it when the good part comes on.
    for (let beat = 1; beat < 2; beat += 0.01) if (hallAt(beat).lecture >= REEL.at(-2)!.until) expect(here(beat)).toBeLessThan(seats.length * 0.2);
  });

  it('rests on finished pictures, with one line of words for each', () => {
    expect(TIMES).toHaveLength(READY.length);
    expect(READY.map((beat) => hallAt(beat).line)).toEqual([0, 1, 2, 3, 4, 4, 5]);
    expect(LINES).toHaveLength(6);
    expect(READY.map((beat) => hallAt(beat).curtain)).toEqual([0, 0, 0, 1, 1, 1, 1]);
    expect(READY.slice(3).map((beat) => hallAt(beat).reel)).toEqual([0, 1, 2, 3]);
    expect(hallAt(LAST).whole).toBe(1);
  });

  it('opens on Undone with the same picture the first showing ended on', () => {
    const last = hallAt(READY[2]);
    expect(clockAt(last.lecture)).toBe(clockAt(BITS[0].second / LECTURE.seconds));
    expect(REEL.at(-1)).toMatchObject({ image: BITS[0].image, says: BITS[0].says });
  });

  it('asks before it answers', () => {
    READY.slice(3).forEach((beat, index) => expect(hallAt(beat).asked[index]).toBe(1));
    for (let beat = 0; beat <= LAST; beat += 0.005) {
      const { reel, asked } = hallAt(beat);
      asked.slice(0, 3).forEach((question, index) => { if (reel > index) expect(question).toBeGreaterThan(1); });
    }
  });

  it('takes its parts from different places of the lecture', () => {
    const parts = BITS.map(({ second }) => partOf(second));
    expect(new Set(parts).size).toBe(BITS.length);
    parts.forEach((part) => expect(part).toBeLessThan(PARTS));
    expect(clockAt(1)).toBe('2:04:00');
  });
});
