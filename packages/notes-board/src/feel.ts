/** What makes notes and cards feel like things: speed, swing, coasting. All of it stays still for people who asked for less motion. */
export const still = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
export const SPRING = 'cubic-bezier(0.3, 1.45, 0.5, 1)';
export const SETTLE = 'cubic-bezier(0.16, 1, 0.3, 1)';

export function play(el: Element | null | undefined, frames: Keyframe[], duration: number, easing = SETTLE): Animation | undefined {
  return el && typeof el.animate === 'function' && !still() ? el.animate(frames, { duration, easing }) : undefined;
}

/** How fast a pointer goes, in pixels per millisecond. A pointer that rested before it let go has no speed. */
export function pace() {
  let seen: [number, number, number][] = [];
  return {
    add(x: number, y: number, t = performance.now()) {
      seen = [...seen.filter((one) => t - one[0] < 100), [t, x, y]];
    },
    now(t = performance.now()): [number, number] {
      const recent = seen.filter((one) => t - one[0] < 100);
      const [from, to] = [recent[0], recent[recent.length - 1]];
      if (!from || !to || from === to || t - to[0] > 60) return [0, 0];
      const time = Math.max(16, to[0] - from[0]);
      return [(to[1] - from[1]) / time, (to[2] - from[2]) / time];
    },
  };
}

/** Keeps moving after a throw and slows down by itself. Returns how to stop it. */
export function coast([vx, vy]: [number, number], move: (dx: number, dy: number) => void, done: () => void = () => {}): () => void {
  const speed = Math.hypot(vx, vy);
  if (speed < 0.25 || still()) {
    done();
    return () => {};
  }
  const most = Math.min(1, 1.8 / speed);
  let [x, y, last, frame] = [vx * most, vy * most, performance.now(), 0];
  const step = () => {
    const now = performance.now();
    const time = Math.min(40, now - last);
    last = now;
    move(x * time, y * time);
    const slower = Math.exp(-time / 260);
    x *= slower;
    y *= slower;
    if (Math.hypot(x, y) > 0.03) frame = requestAnimationFrame(step);
    else done();
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

/** A thing held at one point, that hangs behind when it is moved sideways and swings back. */
export function hang(most = 5) {
  let [angle, turn, pull, last] = [0, 0, 0, 0];
  return {
    push(dx: number) {
      pull = Math.max(-most, Math.min(most, pull * 0.6 + dx * 0.28));
    },
    /** The angle now, in degrees. `rest` says that it hangs still. */
    step(now = performance.now()): { angle: number; rest: boolean } {
      if (still()) return { angle: 0, rest: true };
      const time = Math.min(32, last ? now - last : 16) / 16;
      last = now;
      turn = (turn + (pull - angle) * 0.14 * time) * 0.8 ** time;
      angle += turn * time;
      pull *= 0.86 ** time;
      const rest = Math.abs(angle) + Math.abs(turn) + Math.abs(pull) < 0.05;
      if (rest) [angle, turn, pull, last] = [0, 0, 0, 0];
      return { angle, rest };
    },
  };
}

/** True once something was shaken from side to side, on purpose. */
export function shaken() {
  let [from, way] = [NaN, 0];
  let turns: number[] = [];
  return (x: number, t = performance.now()): boolean => {
    if (Number.isNaN(from)) from = x;
    const now = Math.sign(x - from);
    if (!way) [way, from] = [now, x];
    else if (now !== way && Math.abs(x - from) > 24) {
      turns = [...turns.filter((one) => t - one < 650), t];
      way = now;
      from = x;
    } else if (now === way) from = x;
    return turns.length >= 4;
  };
}

/** A few dots that fly off when something is done. */
export function sparks(x: number, y: number, colours: readonly string[]) {
  if (still() || !document.body.animate) return;
  for (let n = 0; n < 12; n += 1) {
    const dot = document.createElement('i');
    const way = (n / 12) * Math.PI * 2 + Math.random() * 0.4;
    const far = 26 + Math.random() * 30;
    const size = 5 + Math.random() * 4;
    Object.assign(dot.style, { position: 'fixed', left: `${x - size / 2}px`, top: `${y - size / 2}px`, width: `${size}px`, height: `${size}px`, borderRadius: n % 3 ? '50%' : '2px', background: colours[n % colours.length], pointerEvents: 'none', zIndex: '2000' });
    dot.setAttribute('aria-hidden', 'true');
    document.body.append(dot);
    const gone = dot.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${Math.cos(way) * far}px, ${Math.sin(way) * far}px)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${Math.cos(way) * far * 1.15}px, ${Math.sin(way) * far + 22}px) scale(0.3)`, opacity: 0 },
    ], { duration: 620 + Math.random() * 160, easing: 'cubic-bezier(0.15, 0.8, 0.4, 1)' });
    gone.onfinish = gone.oncancel = () => dot.remove();
  }
}
