import { describe, expect, it } from 'vitest';
import { WORLDS, worldFor } from '../worlds';

const world = (text: string) => WORLDS[worldFor(text)]?.id;

describe('worldFor', () => {
  it('takes each goal to its own world', () => {
    for (const { id, goal } of WORLDS) expect(world(goal)).toBe(id);
  });

  it('follows a visitor’s own words', () => {
    expect(world('how do black holes work')).toBe('space');
    expect(world('what do sharks eat')).toBe('sea');
    expect(world('Roman history')).toBe('egypt');
    expect(world('jazz piano')).toBe('music');
  });

  it('stays put when nothing fits', () => {
    expect(world('search engine marketing')).toBeUndefined();
    expect(world('')).toBeUndefined();
  });
});
