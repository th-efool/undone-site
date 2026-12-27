import { describe, expect, it } from 'vitest';
import { BITS, FILLED, LINES, READY, TALK, TIMES, TIMES_TOGETHER, friendAt } from '../story';

const beats = Array.from({ length: 801 }, (_, n) => n / 100);
const saidAt = (beat: number) => TALK[friendAt(beat).talk]?.text;

describe('friendAt', () => {
  it('rests once on every line, and takes a moment to get there', () => {
    expect(READY.map((beat) => friendAt(beat).line)).toEqual(LINES.map((_, line) => line));
    expect(TIMES).toHaveLength(READY.length);
  });

  it('turns every time together, and every bit, into a photo that stays', () => {
    expect(friendAt(1).photos).toEqual([1, 1, 1, 0]);
    expect(friendAt(2).photos).toEqual(TIMES_TOGETHER.map(() => 1));
    expect(friendAt(7).bits).toEqual([1, 1, 1, 0]);
    expect(friendAt(8).bits).toEqual(BITS.map(() => 1));
    expect(friendAt(7).bit).toBe(BITS.length - 1);
  });

  it('puts the frame away only while the photos are in the middle', () => {
    expect(friendAt(1).frame).toBe(1);
    expect(friendAt(2)).toMatchObject({ frame: 0, gather: 1, gone: 0 });
    expect(friendAt(3)).toMatchObject({ frame: 1, gone: 1, birth: 1 });
  });

  it('shows one thing after the other: the nap, the three hours, the feed', () => {
    expect(friendAt(4)).toMatchObject({ asleep: 1, wheat: 0 });
    expect(friendAt(5)).toMatchObject({ wheat: 1, bar: 1, cut: 0, fill: 0, open: 0 });
    expect(friendAt(6)).toMatchObject({ bar: 0, open: 1, bit: 0 });
  });

  it('fills the three hours bit by bit, and only then calls it finished', () => {
    expect([...FILLED].sort((a, b) => a - b)).toEqual(FILLED.map((_, turn) => turn));
    expect(friendAt(7)).toMatchObject({ bar: 0, fill: 0, finished: 0 });
    expect(friendAt(7.6)).toMatchObject({ bar: 1, fill: 1, finished: 0, line: 7 });
    expect(friendAt(8)).toMatchObject({ bar: 1, cut: 0, fill: 1, finished: 1 });
  });

  it('lets one of them speak at a time, and says something at each telling', () => {
    TALK.slice(1).forEach(({ from }, index) => expect(from).toBeGreaterThanOrEqual(TALK[index].to));
    expect([0.05, 3, 4, 5, 8].map(saidAt)).toEqual(['So I’m fifteen, right…', 'Remember where we stopped!', 'So then I turned one…', 'Before pizza, there was wheat.', 'That was three hours?']);
    expect([2, 6, 7].map(saidAt)).toEqual([undefined, undefined, undefined]);
  });

  it('never leaves its range', () => {
    for (const beat of beats) {
      const { line, talk, bit, bitReel, photos, bits, ...glides } = friendAt(beat);
      for (const value of [...photos, ...bits, ...Object.values(glides)]) {
        expect(value).toBeGreaterThanOrEqual(-1e-9);
        expect(value).toBeLessThanOrEqual(1 + 1e-9);
      }
      expect(line).toBeLessThan(LINES.length);
      expect(talk).toBeLessThan(TALK.length);
      expect(bit).toBe(Math.round(bitReel));
    }
  });
});
