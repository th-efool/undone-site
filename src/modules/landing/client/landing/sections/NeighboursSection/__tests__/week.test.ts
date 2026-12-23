import { describe, expect, it } from 'vitest';
import { LINES, NEIGHBOURS, READY, SAID, TIMES, houseAt, rankOf } from '../week';

const last = READY.at(-1)!;
const heard = (beat: number) => SAID.filter((_, index) => houseAt(beat).said[index]).map(({ who }) => who);
const lit = (beat: number) => NEIGHBOURS.filter((_, index) => rankOf(index) < houseAt(beat).wave).length;

describe('two weeks at one building', () => {
  it('has one line of words for every rest', () => {
    expect(TIMES).toHaveLength(READY.length);
    expect(LINES).toHaveLength(READY.length);
    expect(READY.map((beat) => houseAt(beat).line)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('puts her light out alone, and on again with friends', () => {
    expect(READY.map((beat) => Math.round(houseAt(beat).lamp * 100))).toEqual([100, 0, 100, 100, 100, 100, 100]);
    expect(READY.map((beat) => houseAt(beat).friends)).toEqual([false, false, true, true, true, true, true]);
    // The second Thursday it goes out as well, until they call.
    expect(houseAt(4.4).lamp).toBeCloseTo(0);
    expect(heard(4.6)).toEqual(['cook', 'bed']);
  });

  it('never shows her asleep with the lamp on', () => {
    for (let beat = 0; beat <= last; beat += 0.005) {
      const { asleep, lamp } = houseAt(beat);
      if (asleep) expect(lamp).toBeLessThan(0.45);
      expect(lamp).toBeGreaterThan(-0.001);
      expect(lamp).toBeLessThan(1.001);
    }
  });

  it('lets each of them say one thing at a time, and only up close', () => {
    for (let beat = 0; beat <= last; beat += 0.005) {
      const speaking = heard(beat);
      expect(new Set(speaking).size).toBe(speaking.length);
      if (speaking.length && beat > 1) expect(houseAt(beat).zoom).toBeGreaterThan(0.99);
      if (houseAt(beat).pieces.some(Boolean)) expect(speaking).toHaveLength(0);
    }
  });

  it('lights every window at the end, and none of them before', () => {
    expect(lit(5)).toBe(0);
    expect(lit(last)).toBe(NEIGHBOURS.length);
    expect(houseAt(last)).toMatchObject({ zoom: 0, dial: 1, rise: 1, goals: true });
  });

  it('gives every neighbour a window of their own on both walls', () => {
    const places = (key: 'wide' | 'hand', friends: string[]) => new Set([...friends, ...NEIGHBOURS.map((one) => String(one[key]))]).size;
    expect(places('wide', ['1,1', '2,1', '3,1'])).toBe(15);
    expect(places('hand', ['1,0', '1,1', '1,2'])).toBe(15);
  });
});
