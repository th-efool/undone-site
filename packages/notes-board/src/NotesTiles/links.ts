/** Lines between notes that relate without being joined. Pure geometry, no DOM. */
import { readLineLook, type LineLook } from './arrows';

export interface Box { x: number; y: number; w: number; h: number }

export interface Link extends LineLook {
  to: string;
  label?: string;
}

export type Point = [number, number];
export interface Curve { from: Point; to: Point; d: string; mid: Point; fromSide: Point; toSide: Point }

const SIDES: Point[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/** The middle of a side, moved a little towards the other note but never out at a corner. */
function anchor(a: Box, [sx, sy]: Point, towards: Point): Point {
  const along = (from: number, size: number, other: number) => {
    const edge = Math.min(24, size / 2);
    return from + Math.max(edge, Math.min(size - edge, size / 2 + (other - from - size / 2) * 0.25));
  };
  return sx ? [sx > 0 ? a.x + a.w : a.x, along(a.y, a.h, towards[1])] : [along(a.x, a.w, towards[0]), sy > 0 ? a.y + a.h : a.y];
}
const inside = ([x, y]: Point, b: Box) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h;

/** A soft curve between two notes. It never needs pinning: when one moves, the best sides are found again. `others` are in the way; `sides` are the ones it has to leave by. */
export function curveBetween(a: Box, b: Box, others: readonly Box[] = [], sides: readonly [Point?, Point?] = []): Curve {
  const [mid1, mid2]: Point[] = [[a.x + a.w / 2, a.y + a.h / 2], [b.x + b.w / 2, b.y + b.h / 2]];
  let best: { cost: number; curve: Curve } | null = null;
  for (const s of sides[0] ? [sides[0]] : SIDES) for (const t of sides[1] ? [sides[1]] : SIDES) {
    const [from, to] = [anchor(a, s, mid2), anchor(b, t, mid1)];
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const curve = through(from, s, to, t);
    const blocked = others.reduce((sum, o) => sum + (inside([from[0] + s[0] * 6, from[1] + s[1] * 6], o) || inside([to[0] + t[0] * 6, to[1] + t[1] * 6], o) ? 900 : inside(curve.mid, o) ? 300 : 0), 0);
    const away = (dx * s[0] + dy * s[1] < 0 ? 260 : 0) + (dx * t[0] + dy * t[1] > 0 ? 260 : 0);
    // Straight across reads better than round a corner.
    const cost = Math.hypot(dx, dy) + blocked + away + (s[0] === -t[0] && s[1] === -t[1] ? 0 : 60);
    if (!best || cost < best.cost) best = { cost, curve };
  }
  return best!.curve;
}

export function through(from: Point, fromSide: Point, to: Point, toSide: Point): Curve {
  const bend = Math.max(24, Math.min(140, Math.hypot(to[0] - from[0], to[1] - from[1]) / 2.4));
  const c1: Point = [from[0] + fromSide[0] * bend, from[1] + fromSide[1] * bend];
  const c2: Point = [to[0] + toSide[0] * bend, to[1] + toSide[1] * bend];
  const n = (v: number) => Math.round(v * 10) / 10;
  const mid: Point = [(from[0] + 3 * c1[0] + 3 * c2[0] + to[0]) / 8, (from[1] + 3 * c1[1] + 3 * c2[1] + to[1]) / 8];
  return { from, to, fromSide, toSide, mid, d: `M${n(from[0])} ${n(from[1])}C${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(to[0])} ${n(to[1])}` };
}

/** The two strokes of an arrow that ends here. `side` points away from the note. */
export function arrowAt([x, y]: Point, [sx, sy]: Point, size = 9): string {
  const [bx, by] = [x + sx * size, y + sy * size];
  const [px, py] = [-sy * size * 0.62, sx * size * 0.62];
  return `M${bx + px} ${by + py}L${x} ${y}L${bx - px} ${by - py}`;
}

export const readLinks = (value: unknown, own: string): Link[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  const links = value.flatMap((raw): Link[] => {
    const { to, label } = (raw ?? {}) as Record<string, unknown>;
    if (typeof to !== 'string' || !to || to === own || seen.has(to)) return [];
    seen.add(to);
    return [{ to, ...(typeof label === 'string' && label.trim() && { label: label.slice(0, 80) }), ...readLineLook(raw as Record<string, unknown>) }];
  }).slice(0, 200);
  return links.length ? links : undefined;
};
