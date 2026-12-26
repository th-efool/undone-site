import { describe, expect, it } from 'vitest';
import { COMING, FAST, READY, STARTED, STEPS, THINGS, TIMES, skyAt } from '../pile';

const every = Array.from({ length: 2600 }, (_, n) => n / 100);
const all = THINGS.map((_, index) => index);

describe('the pile in the sky', () => {
  it('joins only stars that exist, and leaves none on its own', () => {
    for (const { stars, lines } of THINGS) {
      const joined = new Set(lines.flat());
      expect([...joined].every((star) => star < stars.length)).toBe(true);
      expect(joined.size).toBe(stars.length);
    }
  });

  it('says one thing at a time: never a line of the story over the words of a thing', () => {
    for (const beat of every) {
      const { line, told, near } = skyAt(beat);
      expect(line !== null && told >= 0, `at ${beat}`).toBe(false);
      expect(near.filter((value) => value > 0.5).length, `at ${beat}`).toBeLessThan(2);
    }
  });

  it('meets every thing as she left it, then finishes them in the same order', () => {
    const shown = every.map(skyAt).filter(({ left }) => left);
    const inOrder = (list: typeof shown) => list.map(({ told }) => told).filter((told, n, whole) => told !== whole[n - 1]);
    const before = shown.filter(({ done }) => !done.includes(true));
    expect(inOrder(before)).toEqual([...all, 0]);
    expect(inOrder(shown)).toEqual([...all, ...all]);
    // What it was is read before what became of it.
    for (const thing of all) expect(shown.filter(({ told, done }) => told === thing && !done[thing]).length).toBeGreaterThan(70);
    // And what became of it stays long enough to be read as well.
    for (const thing of all) expect(shown.filter(({ told, done }) => told === thing && done[thing]).length).toBeGreaterThan(100);
    const times = COMING.map(({ at }) => at);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('starts with every thing barely begun and ends with all of them done', () => {
    expect(skyAt(1.4)).toMatchObject({ line: 'pile', lit: all.map(() => STARTED) });
    expect(skyAt(READY[READY.length - 1])).toMatchObject({ line: 'end', done: all.map(() => true), together: 1, gloom: 0 });
  });

  it('rests only where there is something to read', () => {
    for (const beat of STEPS) { const { line, left } = skyAt(beat); expect(line !== null || left, `at ${beat}`).toBe(true); }
    expect(READY.every((beat) => STEPS.includes(beat))).toBe(true);
    expect([TIMES.length, FAST.length]).toEqual([READY.length, READY.length]);
  });
});
