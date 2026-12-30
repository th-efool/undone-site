// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { inside, lineUp } from '../hooks/useFloating';
import { dialed } from '../room/components/TimerRing';
import { taskLoad } from '../room/carryTask';

const ROOM = { left: 64, width: 1336, height: 900 };
const SIZE = { width: 300, height: 200 };
const at = (minutes: number): [number, number] => [Math.sin((minutes / 60) * 2 * Math.PI), -Math.cos((minutes / 60) * 2 * Math.PI)];

describe('panels that float', () => {
  it('stay in the room, never under the bar of the site', () => {
    expect(inside({ x: -500, y: -500 }, SIZE, ROOM)).toEqual({ x: 72, y: 8 });
    expect(inside({ x: 5000, y: 5000 }, SIZE, ROOM)).toEqual({ x: 1092, y: 692 });
  });

  it('fall into a line that is close, and stay where they are otherwise', () => {
    expect(lineUp({ x: 90, y: 300 }, SIZE, ROOM, [], 815)).toEqual({ x: 84, y: 300 });
    expect(lineUp({ x: 500, y: 598 }, SIZE, ROOM, [], 815)).toEqual({ x: 500, y: 601 });
    expect(lineUp({ x: 500, y: 300 }, SIZE, ROOM, [], 815)).toEqual({ x: 500, y: 300 });
  });

  it('stand beside a neighbour with the usual gap', () => {
    const other = { left: 400, top: 200, right: 700, bottom: 420 };
    expect(lineUp({ x: 706, y: 208 }, SIZE, ROOM, [other], 815)).toEqual({ x: 714, y: 200 });
    // One that is far below has no say in it.
    expect(lineUp({ x: 706, y: 600 }, SIZE, ROOM, [other], 900)).toEqual({ x: 706, y: 600 });
  });
});

describe('the dial', () => {
  it('reads minutes like a kitchen timer', () => {
    expect(dialed(...at(15), 25, 120)).toBe(15);
    expect(dialed(...at(40), 25, 120)).toBe(40);
  });

  it('never jumps over the top', () => {
    expect(dialed(...at(3), 58, 120)).toBe(60);
    expect(dialed(...at(57), 2, 120)).toBe(1);
  });

  it('keeps to the most a break can have', () => {
    expect(dialed(...at(45), 20, 30)).toBe(30);
  });
});

describe('a task that is carried', () => {
  const page = () => {
    document.body.innerHTML = '<ul><li id="task"></li></ul><section data-panel="timer"><b id="clock"></b></section><button data-day="2027-01-04"></button><p id="nowhere"></p>';
    const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
    return { find, moves: { work: vi.fn(), plan: vi.fn(), remove: vi.fn() } };
  };

  it('is worked on over the timer and planned over a day', () => {
    const { find, moves } = page();
    const { goal } = taskLoad(find('#task'), moves);
    const timer = goal!(find('#clock'))!;
    expect(timer.says).toBe('Work on it');
    timer.run();
    expect(moves.work).toHaveBeenCalledOnce();
    goal!(find('[data-day]'))!.run();
    expect(moves.plan.mock.calls[0][0].toDateString()).toBe(new Date(2027, 0, 4).toDateString());
    expect(goal!(find('#nowhere'))).toBeNull();
  });

  it('that is done cannot be worked on', () => {
    const { find, moves } = page();
    expect(taskLoad(find('#task'), { ...moves, work: undefined }).goal!(find('#clock'))).toBeNull();
  });
});
