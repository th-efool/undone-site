// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { coast, hang, pace, shaken } from '../feel';

const motion = (less: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: less }));
afterEach(() => vi.unstubAllGlobals());

describe('how things feel', () => {
  it('knows a throw from a pointer that rested before it let go', () => {
    const speed = pace();
    speed.add(0, 0, 0);
    speed.add(50, 0, 25);
    speed.add(100, 0, 50);
    expect(speed.now(55)).toEqual([2, 0]);
    expect(speed.now(200)).toEqual([0, 0]);
  });

  it('counts quick turns as shaking, and a slow or a small wobble not', () => {
    const run = (size: number, gap: number) => {
      const test = shaken();
      return [0, 1, 0, 1, 0, 1, 0].map((way, n) => test(way * size, n * gap)).some(Boolean);
    };
    expect(run(80, 90)).toBe(true);
    expect(run(80, 400)).toBe(false);
    expect(run(15, 90)).toBe(false);
  });

  it('swings within its limit and comes to rest', () => {
    motion(false);
    const swing = hang(5);
    let most = 0;
    let rest = false;
    for (let n = 0; n < 400 && !rest; n += 1) {
      if (n < 10) swing.push(60);
      const now = swing.step(1000 + n * 16);
      most = Math.max(most, Math.abs(now.angle));
      rest = n > 10 && now.rest;
    }
    expect(most).toBeGreaterThan(1);
    expect(most).toBeLessThan(8);
    expect(rest).toBe(true);
  });

  it('keeps still for people who asked for less motion', () => {
    motion(true);
    const move = vi.fn();
    const done = vi.fn();
    coast([3, 0], move, done);
    expect(done).toHaveBeenCalledOnce();
    expect(move).not.toHaveBeenCalled();
    const swing = hang();
    swing.push(100);
    expect(swing.step()).toEqual({ angle: 0, rest: true });
  });
});
