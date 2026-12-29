/** Lines drawn by hand. Each is kept as a path, with how it was drawn in front of it: `colour,width,marker;`. Pure, no DOM. */
export type Point = [number, number];
export interface Pen { colour: number; width: number; marker: boolean }

export const PEN_COLOURS = ['#241326', '#A92A1C', '#17646B', '#23527A', '#98490A'];
export const MARKER_COLOURS = ['#F2A02E', '#F0826C', '#4FAFAA', '#6FA9CF', '#C77BA0'];
export const PEN_NAMES = ['Ink', 'Red', 'Teal', 'Blue', 'Amber'];
export const WIDTHS = [2.5, 4, 8];
const HOW = /^(\d),([\d.]{1,4}),([01]);/;

export const goodLine = (line: unknown): line is string => typeof line === 'string' && /^(?:\d,[\d.]{1,4},[01];)?[MLQh\d\s.,-]+$/.test(line);

/** A path and how it looks. Older lines have no look of their own. */
export function readLine(line: string): { d: string; pen: Pen | null } {
  const how = line.match(HOW);
  return how ? { d: line.slice(how[0].length), pen: { colour: Math.min(4, +how[1]), width: Math.min(40, Math.max(0.5, +how[2] || 4)), marker: how[3] === '1' } } : { d: line, pen: null };
}
export const writeLine = (d: string, pen: Pen) => `${pen.colour},${pen.width},${pen.marker ? 1 : 0};${d}`;

export function drawLine(line: string, scale = 1, usual = 4): string {
  const { d, pen } = readLine(line);
  if (!pen) return `<path d="${d}" stroke-width="${usual}"/>`;
  const colour = (pen.marker ? MARKER_COLOURS : PEN_COLOURS)[pen.colour];
  return `<path d="${d}" stroke="${colour}" stroke-width="${pen.width * scale * (pen.marker ? 3.5 : 1)}"${pen.marker ? ' opacity="0.42"' : ''}/>`;
}

export function toPath(points: readonly Point[]): string {
  const n = (v: number) => v.toFixed(1);
  if (points.length < 2) return `M${n(points[0][0])} ${n(points[0][1])}h.1`;
  let d = `M${n(points[0][0])} ${n(points[0][1])}`;
  for (let k = 1; k < points.length - 1; k += 1) d += `Q${n(points[k][0])} ${n(points[k][1])} ${n((points[k][0] + points[k + 1][0]) / 2)} ${n((points[k][1] + points[k + 1][1]) / 2)}`;
  const end = points[points.length - 1];
  return `${d}L${n(end[0])} ${n(end[1])}`;
}

/** Moves every point of a kept line. `h` only ever ends a dot, so it stays. */
export const movePath = (line: string, move: (x: number, y: number) => Point): string => {
  const { d, pen } = readLine(line);
  const moved = d.replace(/(-?\d+(?:\.\d+)?)[ ,]+(-?\d+(?:\.\d+)?)/g, (_, x, y) => move(+x, +y).map((n) => n.toFixed(1)).join(' '));
  return pen ? writeLine(moved, pen) : moved;
};
const pointsOf = (line: string): Point[] => [...readLine(line).d.matchAll(/(-?\d+(?:\.\d+)?)[ ,]+(-?\d+(?:\.\d+)?)/g)].map((m) => [+m[1], +m[2]]);

function toSegment([px, py]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const [dx, dy] = [bx - ax, by - ay];
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
/** Whether a rubber at this point touches the line. */
export const touches = (line: string, at: Point, reach: number): boolean => {
  const points = pointsOf(line);
  return points.some((point, n) => toSegment(at, point, points[n + 1] ?? point) <= reach + (readLine(line).pen?.width ?? 4) / 2);
};

/** What somebody meant when they held still at the end: a line, a circle or a box. Null when it is just writing. */
export function straighten(points: readonly Point[]): Point[] | null {
  if (points.length < 4) return null;
  const [first, last] = [points[0], points[points.length - 1]];
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [w, h] = [x1 - x0, y1 - y0];
  const size = Math.hypot(w, h);
  if (size < 24) return null;
  const ends = Math.hypot(first[0] - last[0], first[1] - last[1]);
  if (ends > size * 0.6) {
    const off = Math.max(...points.map((p) => toSegment(p, first, last)));
    if (off > ends * 0.14) return null;
    const [dx, dy] = [last[0] - first[0], last[1] - first[1]];
    // Nearly level is level, nearly upright is upright.
    if (Math.abs(dy) < Math.abs(dx) * 0.09) return [first, [last[0], first[1]]];
    if (Math.abs(dx) < Math.abs(dy) * 0.09) return [first, [first[0], last[1]]];
    return [first, last];
  }
  if (ends > size * 0.35 || Math.min(w, h) < 12) return null;
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
  const round = mean(points.map(([x, y]) => Math.abs(Math.hypot((x - cx) / (w / 2), (y - cy) / (h / 2)) - 1)));
  const square = mean(points.map(([x, y]) => Math.min(Math.abs(x - x0), Math.abs(x - x1), Math.abs(y - y0), Math.abs(y - y1)) / Math.min(w, h)));
  if (Math.min(round, square) > 0.16) return null;
  if (square * 1.6 < round) {
    // Many points along each side, so rounding the path does not round the corners much.
    const corners: Point[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
    return corners.flatMap((corner, n): Point[] => {
      const next = corners[n + 1];
      return next ? [0, 0.02, 0.5, 0.98].map((t): Point => [corner[0] + (next[0] - corner[0]) * t, corner[1] + (next[1] - corner[1]) * t]) : [corner];
    });
  }
  const even = Math.abs(w - h) < Math.max(w, h) * 0.18 ? (w + h) / 4 : 0;
  return Array.from({ length: 41 }, (_, n): Point => [cx + (even || w / 2) * Math.cos((n / 40) * Math.PI * 2), cy + (even || h / 2) * Math.sin((n / 40) * Math.PI * 2)]);
}
