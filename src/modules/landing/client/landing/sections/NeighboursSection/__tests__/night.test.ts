import { describe, expect, it } from 'vitest';
import { PLEDGE_TIMES } from '@/src/modules/social/shared/contracts';
import { nudgeLines } from '@/src/modules/social/shared/nudges';
import { FRIENDS, GOAL, NEIGHBOURS, NUDGES, STAY, STEPS } from '../night';

describe('one building at night', () => {
  it('only shows what the app really does', () => {
    const lines = nudgeLines({ streak: 5, away: 3, minutes: 1, hour: 21, senderDone: true, last: true, pledge: true }, 'Maya', 0);
    for (const { text } of NUDGES) expect(lines).toContain(text);
    expect(PLEDGE_TIMES.some(({ label, target }) => label === GOAL.title && target === GOAL.days)).toBe(true);
  });

  it('nudges each friend once, and is over in five seconds', () => {
    expect(new Set(NUDGES.map(({ to }) => to)).size).toBe(FRIENDS.length);
    expect(NUDGES.every(({ from, to }) => from !== to)).toBe(true);
    expect(STEPS[1] + STAY).toBeLessThan(5000);
  });

  it('gives every neighbour a window of their own on both walls', () => {
    const places = (key: 'wide' | 'hand', friends: string[]) => new Set([...friends, ...NEIGHBOURS.map((one) => String(one[key]))]).size;
    expect(places('wide', ['1,1', '2,1', '3,1'])).toBe(15);
    expect(places('hand', ['1,0', '1,1', '1,2'])).toBe(15);
  });
});
