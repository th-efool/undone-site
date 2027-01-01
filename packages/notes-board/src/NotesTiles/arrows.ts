/** Arrows on the page and how a line looks. Only geometry and strings, no page. */
import { curveBetween, type Box, type Curve, type Point } from './links';
import type { Tile } from './tile';

/** A line between two notes and an arrow drawn by hand share one look. */
export interface LineLook {
  /** Arrow heads: none, at the far end, or at both. */
  dir?: 0 | 1 | 2;
  form?: 'straight' | 'curve' | 'corner';
  dash?: 'dash' | 'dots';
  bold?: 1 | 3;
  /** One of the page's colours. Without it, ink. */
  paint?: number;
}
/** Where an end of an arrow is held: at one spot on a note, or (older ones) wherever its edge is nearest. */
export interface Hold { id: string; at?: Point }

export const HEADS = [[0, 'None'], [1, 'One'], [2, 'Both']] as const;
export const FORMS = [['straight', 'Straight'], ['curve', 'Curved'], ['corner', 'Corners']] as const;
export const DASHES = [['', 'Solid'], ['dash', 'Dashed'], ['dots', 'Dotted']] as const;
export const WEIGHTS = [[1, 'Thin'], [2, 'Medium'], [3, 'Thick']] as const;

export function readLineLook(raw: Record<string, unknown>): LineLook {
  return {
    ...((raw.dir === 1 || raw.dir === 2) && { dir: raw.dir }),
    ...(FORMS.some(([key]) => key === raw.form) && { form: raw.form as LineLook['form'] }),
    ...((raw.dash === 'dash' || raw.dash === 'dots') && { dash: raw.dash }),
    ...((raw.bold === 1 || raw.bold === 3) && { bold: raw.bold }),
    ...(Number.isInteger(raw.paint) && (raw.paint as number) >= 0 && (raw.paint as number) <= 4 && { paint: raw.paint as number }),
  };
}

const pair = (value: unknown): value is Point => Array.isArray(value) && value.length === 2 && value.every((n) => typeof n === 'number' && Number.isFinite(n));
/** What is stored of an arrow, checked. Null when it has no two ends. */
export function readArrow(raw: Record<string, unknown>): Pick<Tile, 'ends' | 'on'> | null {
  if (!Array.isArray(raw.ends) || raw.ends.length !== 2 || !raw.ends.every(pair)) return null;
  const on = (Array.isArray(raw.on) ? raw.on : []).slice(0, 2).map((one): Hold | null => {
    const { id, at } = (one ?? {}) as Record<string, unknown>;
    return typeof id === 'string' && id ? { id, ...(pair(at) && { at: [Math.min(1, Math.max(0, at[0])), Math.min(1, Math.max(0, at[1]))] as Point }) } : null;
  });
  return { ends: [raw.ends[0], raw.ends[1]], ...(on.some(Boolean) && { on: [on[0] ?? null, on[1] ?? null] }) };
}

/** A spot right on the edge of a note is left straight out of that side. */
function sideAt(at: Point | undefined): Point | undefined {
  if (!at) return undefined;
  return at[0] === 0 ? [-1, 0] : at[0] === 1 ? [1, 0] : at[1] === 0 ? [0, -1] : at[1] === 1 ? [0, 1] : undefined;
}
/** The line of an arrow now, with its ends wherever the notes that hold them are. */
export function lineOfArrow(arrow: Tile, boxOf: (id: string) => Box | undefined): Curve {
  const box = (n: 0 | 1): Box => {
    const hold = arrow.on?.[n];
    const b = hold && boxOf(hold.id);
    if (b) return hold.at ? { x: b.x + hold.at[0] * b.w, y: b.y + hold.at[1] * b.h, w: 0, h: 0 } : b;
    return { x: arrow.x + arrow.ends![n][0], y: arrow.y + arrow.ends![n][1], w: 0, h: 0 };
  };
  return curveBetween(box(0), box(1), [], [sideAt(arrow.on?.[0]?.at), sideAt(arrow.on?.[1]?.at)]);
}
/** Gives an arrow these two ends. */
export function setEnds(arrow: Tile, [a, b]: readonly [Point, Point]): void {
  arrow.x = Math.round(Math.min(a[0], b[0]));
  arrow.y = Math.round(Math.min(a[1], b[1]));
  arrow.w = Math.max(1, Math.round(Math.abs(a[0] - b[0])));
  arrow.h = Math.max(1, Math.round(Math.abs(a[1] - b[1])));
  arrow.ends = [a, b].map(([x, y]) => [Math.round(x - arrow.x), Math.round(y - arrow.y)]) as [Point, Point];
}

const n1 = (v: number) => Math.round(v * 10) / 10;
function corners({ from, to, fromSide, toSide }: Curve): Point[] {
  const level = fromSide[0] !== 0;
  if (level === (toSide[0] !== 0)) {
    const mid = level ? (from[0] + to[0]) / 2 : (from[1] + to[1]) / 2;
    return level ? [from, [mid, from[1]], [mid, to[1]], to] : [from, [from[0], mid], [to[0], mid], to];
  }
  return [from, level ? [to[0], from[1]] : [from[0], to[1]], to];
}
/** The path of a line, where its words go, and which way it comes in at each end. */
export function shapeOf(line: Curve, form: LineLook['form'] = 'curve'): { d: string; mid: Point; ends: [Point, Point] } {
  const { from, to } = line;
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  if (form === 'straight') {
    const u: Point = [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
    return { d: `M${n1(from[0])} ${n1(from[1])}L${n1(to[0])} ${n1(to[1])}`, mid: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], ends: [u, [-u[0], -u[1]]] };
  }
  if (form === 'curve') return { d: line.d, mid: line.mid, ends: [line.fromSide, line.toSide] };
  const points = corners(line).filter((p, n, all) => !n || Math.hypot(p[0] - all[n - 1][0], p[1] - all[n - 1][1]) > 0.5);
  const toward = (a: Point, b: Point, r: number) => { const size = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return `${n1(a[0] + ((b[0] - a[0]) * r) / size)} ${n1(a[1] + ((b[1] - a[1]) * r) / size)}`; };
  const d = points.map((p, n) => {
    if (!n) return `M${n1(p[0])} ${n1(p[1])}`;
    const next = points[n + 1];
    if (!next) return `L${n1(p[0])} ${n1(p[1])}`;
    const before = points[n - 1];
    const r = Math.min(14, Math.hypot(p[0] - before[0], p[1] - before[1]) / 2, Math.hypot(p[0] - next[0], p[1] - next[1]) / 2);
    return `L${toward(p, before, r)}Q${n1(p[0])} ${n1(p[1])} ${toward(p, next, r)}`;
  }).join('');
  const way = (a: Point, b: Point): Point => { const size = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / size, (b[1] - a[1]) / size]; };
  const half = points.length >> 1;
  const mid: Point = points.length % 2 ? points[half] : [(points[half - 1][0] + points[half][0]) / 2, (points[half - 1][1] + points[half][1]) / 2];
  return { d, mid, ends: [way(points[0], points[1] ?? to), way(points.at(-1)!, points.at(-2) ?? from)] };
}
