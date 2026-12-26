import { describe, expect, it } from 'vitest';
import { stopsOf } from '../pace/cadence';
import { createRide } from '../pace/ride';

describe('the cadence of the wide page', () => {
  it('rests at the top of every section and where a section asks, and shows the lower edge of a tall one', () => {
    const stops = stopsOf([
      { top: 0, height: 900 },
      { top: 900, height: 2700, rests: [[0, 1000], [0.5, 2000], [1, 1500]] },
      { top: 3600, height: 1400 },
    ], 900);
    expect(stops.map(({ y }) => y)).toEqual([0, 900, 1800, 2700, 3600, 4100]);
    expect(stops[2].ms).toBe(2000);
  });
});

describe('the ride through the page', () => {
  const road = { stops: [0, 900, 1800, 2700].map((y) => ({ y, ms: 1900 })), free: 2700, end: 4000, screen: 900 };
  /** Plays pushes, given as [time, size], and returns where the page is every 16 ms. */
  function play(pushes: [number, number][], { from = 0, soft = false, ms = 6000 } = {}) {
    const ride = createRide();
    const waiting = [...pushes];
    const way = [from];
    for (let time = 16; time <= ms; time += 16) {
      while (waiting.length && waiting[0][0] <= time) ride.push(way.at(-1)!, waiting.shift()![1], time, road, soft);
      way.push(ride.moving() ? ride.after(16, time) : way.at(-1)!);
    }
    return way;
  }
  it('lets a scene be read at its own pace however hard the wheel is turned, where it asks for that', () => {
    const arrives = (fast?: number) => {
      const ride = createRide();
      const slow = { ...road, stops: road.stops.map((stop) => ({ ...stop, fast })) };
      let [y, time] = [0, 0];
      while (y < 899 && time < 9000) { time += 16; if (time % 64 === 0) ride.push(y, 120, time, slow, false); y = ride.after(16, time); }
      return time;
    };
    expect(arrives(1)).toBeGreaterThan(1500);
    expect(arrives(1)).toBeGreaterThan(arrives() * 1.5);
  });

  const goesBack = (way: number[]) => way.some((y, n) => n > 0 && y < way[n - 1] - 0.5);

  it('moves on the very next frame, and one notch carries on to the next picture', () => {
    const way = play([[0, 100]]);
    expect(way[2]).toBeGreaterThan(5);
    expect(way.at(-1)).toBe(900);
    expect(goesBack(way)).toBe(false);
  });

  it('answers every notch of someone who keeps turning the wheel, and never stands still under the hand', () => {
    const way = play(Array.from({ length: 12 }, (_, n) => [n * 180, 100]));
    way.slice(2, 130).forEach((y, n) => expect(y - way[n + 1]).toBeGreaterThan(0.5));
  });

  it('plays one scene at its own pace for a button too, and hurries only past several', () => {
    const took = (to: number) => {
      const ride = createRide();
      ride.glideTo(0, to, road);
      let ms = 0;
      while (ride.moving() && ms < 9000) ride.after(16, ms += 16);
      return ms;
    };
    expect(took(900)).toBeGreaterThan(1700);
    expect(took(2700)).toBeLessThan(3000);
  });

  it('turns round at once', () => {
    const way = play([[0, 100], [500, -100]]);
    expect(way[42]).toBeLessThan(way[36]);
    expect(way.at(-1)).toBe(0);
  });

  it('takes a hard flick of a trackpad no faster than the scene allows, and settles on a picture', () => {
    const way = play(Array.from({ length: 90 }, (_, n) => [n * 16, 120 * 0.94 ** n]), { soft: true });
    way.slice(1).forEach((y, n) => expect(y - way[n]).toBeLessThan(30));
    expect(road.stops.map(({ y }) => y)).toContain(way.at(-1));
    expect(goesBack(way)).toBe(false);
  });

  it('comes back from a nudge, and scrolls freely among the questions', () => {
    expect(play([[0, 8], [16, 8]], { soft: true }).at(-1)).toBe(0);
    expect(play([[0, 100], [200, 100]], { from: 2900 }).at(-1)).toBe(3100);
    expect(play([[0, -100]], { from: 2750 }).at(-1)).toBe(2700);
    expect(play([[0, -100]], { from: 2700 }).at(-1)).toBe(1800);
  });
});
