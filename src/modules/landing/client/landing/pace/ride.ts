import type { Stop } from './cadence';

export interface Road {
  stops: Stop[];
  /** From here down the page scrolls freely. */
  free: number;
  end: number;
  screen: number;
}

/** How much faster than its own pace a scene may be pushed, unless it says otherwise. */
const FAST = 3;
/** Pixels the hand has to go before a nudge means "go on". */
const MEANT = 30;

/**
 * How the page moves on a computer. It follows the hand: every step of the wheel or the fingers moves it at once and by as
 * much. On top of that a scene carries itself: once under way it goes on at its own pace, also when the hand has stopped,
 * and comes to rest at the next picture. A hand that asks for more than the scene allows is held back, not remembered.
 */
export function createRide() {
  let at = 0;
  let speed = 0;
  /** Where the hand has pushed to, and where it started. */
  let hand = 0;
  let from = 0;
  let way = 0;
  let heading: number | null = null;
  let glide = 0;
  let last = -1e9;
  let peak = 0;
  let road: Road = { stops: [], free: Infinity, end: 0, screen: 1 };

  const meant = () => Math.abs(hand - from) > MEANT;
  const within = (y: number) => Math.min(road.end, Math.max(0, y));
  const nextStop = () => (way > 0
    ? road.stops.find(({ y }) => y > hand - MEANT)
    : road.stops.findLast(({ y }) => y < hand + MEANT))?.y;

  /** The pace of the scene the page is in, in pixels a second, and how many times faster it may go. */
  const scene = (): [own: number, fast: number] => {
    const next = Math.max(1, road.stops.findIndex(({ y }) => y > at + (way > 0 ? 1 : -1)));
    const [a, b] = [road.stops[next - 1], road.stops[next]];
    return a && b ? [((b.y - a.y) / b.ms) * (way > 0 ? 1150 : 1600), (way > 0 && b.fast) || FAST] : [road.screen, FAST];
  };

  const step = (seconds: number, time: number) => {
    if (heading === null) return;
    const freely = !glide && hand >= road.free;
    // A touch of the wheel that led nowhere: back to the picture it came from.
    if (!glide && !freely && !meant() && time - last > 160) {
      heading = road.stops.reduce((best, { y }) => (Math.abs(y - at) < Math.abs(best - at) ? y : best), at + road.screen * 0.15);
    }
    const lead = Math.max(0, (hand - at) * way) / 0.12;
    const [own, fast] = scene();
    const limit = glide || (freely ? 6000 : Math.min(own * fast, own + lead));
    const left = heading - at;
    const want = Math.sign(left) * Math.min(limit, Math.abs(left) / (freely ? 0.12 : 0.2));
    speed += (want - speed) * (1 - Math.exp(-seconds / (freely ? 0.03 : 0.05)));
    at += speed * seconds;
    if (Math.abs(heading - at) < 0.5 && Math.abs(speed) < 20) {
      at = heading;
      speed = 0;
      heading = null;
      glide = 0;
    }
  };

  return {
    moving: () => heading !== null,
    stop: () => { heading = null; speed = 0; glide = 0; },
    /** The hand moves by `size` with the page at `y`. `soft` is a trackpad, which goes on by itself after the fingers left. */
    push(y: number, size: number, time: number, now: Road, soft = false) {
      road = now;
      const amount = Math.abs(size);
      const dir = Math.sign(size);
      const fresh = time - last > 200;
      last = time;
      peak = fresh ? amount : Math.max(amount, peak * 0.97);
      if (soft && y < road.free) {
        // The last of a flick, and the twitch of fingers being lifted.
        if (peak > 20 && amount < peak * 0.12) return;
        if (heading !== null && dir !== way && amount < 3) return;
      }
      if (heading === null) { at = y; speed = 0; }
      if (heading === null || dir !== way || glide) { hand = at; from = at; glide = 0; }
      way = dir;
      const ahead = Math.max((hand - at) * way, 0) + amount;
      hand = within(at + way * Math.min(ahead, road.screen * (at >= road.free - 1 ? 2 : 0.5)));
      // Out of the free part, the way back begins at its upper edge.
      if (at > road.free + MEANT) hand = Math.max(hand, road.free);
      heading = hand >= road.free || !meant() ? hand : within(nextStop() ?? hand);
    },
    /** To a place someone asked for with a button. */
    glideTo(y: number, to: number, now: Road) {
      road = now;
      if (heading === null) { at = y; speed = 0; }
      heading = within(to);
      const far = Math.abs(heading - at);
      way = Math.sign(heading - at);
      glide = Math.max(200, (far * 1350) / (700 + 600 * Math.min(2.5, far / road.screen)));
      // One scene on: there is something to watch on the way, so it plays at its own pace.
      const [here, goal] = [at, heading];
      if (goal < road.free && !road.stops.some(({ y }) => (y - here) * way > 1 && (goal - y) * way > 1)) glide = Math.min(glide, scene()[0]);
    },
    /** Where the page is `ms` later. */
    after(ms: number, time: number): number {
      const parts = Math.ceil(ms / 8);
      for (let n = 0; n < parts; n++) step(ms / parts / 1000, time);
      return at;
    },
  };
}
