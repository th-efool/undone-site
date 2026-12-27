import { describe, expect, it } from 'vitest';
import { NEIGHBOURS, REST, SAID, STEPS, says } from '../night';
import type { How } from '../night';

const heard = (step: number, open: How | null = null) => SAID.filter(({ on }) => says(on, step, open)).map(({ who }) => who);

describe('one night at one building', () => {
  it('is over in under four seconds and then says nothing', () => {
    expect(STEPS).toHaveLength(REST);
    expect(STEPS.at(-1)).toBeLessThan(4000);
    expect([0, 1, 2, 3, 4].map((step) => heard(step))).toEqual([[], ['her'], ['her', 'cook', 'bed'], ['cook', 'bed'], []]);
  });

  it('lets a button speak over the evening', () => {
    expect(heard(2, 'chat')).toEqual(['her', 'bed']);
    expect(heard(2, 'link')).toEqual([]);
  });

  it('gives every neighbour a window of their own on both walls', () => {
    const places = (key: 'wide' | 'hand', friends: string[]) => new Set([...friends, ...NEIGHBOURS.map((one) => String(one[key]))]).size;
    expect(places('wide', ['1,1', '2,1', '3,1'])).toBe(15);
    expect(places('hand', ['1,0', '1,1', '1,2'])).toBe(15);
  });
});
