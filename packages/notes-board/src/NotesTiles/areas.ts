/** The shape and the look of an area: a named space behind notes that holds them together. Only numbers and strings, no page. */
import type { Box } from './links';
import type { Tile } from './tile';

export type Corner = [number, number];
export const SHADINGS = [['soft', 'Soft'], ['full', 'Solid'], ['lines', 'Stripes'], ['dots', 'Dots'], ['grid', 'Grid'], ['none', 'Clear']] as const;
export const BORDERS = [['line', 'Line'], ['dash', 'Dashed'], ['none', 'None']] as const;
export type Shading = (typeof SHADINGS)[number][0];
export type Border = (typeof BORDERS)[number][0];
export const LEAST = { w: 120, h: 80 };
const MOST_CORNERS = 40;

/** What is stored of its look, checked. Whatever is missing or wrong stays as it is by default. */
export function readLook(raw: Record<string, unknown>): Pick<Tile, 'pts' | 'shade' | 'edge' | 'sharp' | 'col'> {
  const part = (n: unknown) => typeof n === 'number' && n >= 0 && n <= 1;
  const pts = Array.isArray(raw.pts) && raw.pts.length >= 3 && raw.pts.length <= MOST_CORNERS && raw.pts.every((one) => Array.isArray(one) && one.length === 2 && one.every(part));
  return {
    ...(pts && { pts: (raw.pts as Corner[]).map(([x, y]): Corner => [x, y]) }),
    ...(SHADINGS.some(([key]) => key === raw.shade) && raw.shade !== 'soft' && { shade: raw.shade as Shading }),
    ...(BORDERS.some(([key]) => key === raw.edge) && raw.edge !== 'line' && { edge: raw.edge as Border }),
    ...(raw.sharp === true && { sharp: true }),
    ...(typeof raw.col === 'string' && /^#[0-9a-f]{6}$/i.test(raw.col) && { col: raw.col.toLowerCase() }),
  };
}

export const areaBox = (area: Tile): Box => ({ x: area.x, y: area.y, w: area.w, h: area.h ?? 300 });
const RECTANGLE: Corner[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
export function cornersOf(area: Tile): Corner[] {
  const { x, y, w, h } = areaBox(area);
  return (area.pts ?? RECTANGLE).map(([a, b]) => [x + a * w, y + b * h]);
}
export function boundsOf(corners: readonly Corner[]): Box {
  const [xs, ys] = [corners.map((c) => c[0]), corners.map((c) => c[1])];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
/** Gives it these corners. False, and nothing changes, when it would get too small to use. */
export function setCorners(area: Tile, corners: readonly Corner[]): boolean {
  const all = corners.map(([x, y]): Corner => [Math.round(x), Math.round(y)]);
  const b = boundsOf(all);
  if (all.length < 3 || all.length > MOST_CORNERS || b.w < LEAST.w || b.h < LEAST.h) return false;
  Object.assign(area, b);
  const pts = all.map(([x, y]): Corner => [Number(((x - b.x) / b.w).toFixed(5)), Number(((y - b.y) / b.h).toFixed(5))]);
  if (JSON.stringify(pts) === JSON.stringify(RECTANGLE)) delete area.pts;
  else area.pts = pts;
  return true;
}

export function holds(corners: readonly Corner[], [x, y]: Corner): boolean {
  let inside = false;
  corners.forEach(([ax, ay], n) => {
    const [bx, by] = corners[(n + 1) % corners.length];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside;
}
export const spread = (corners: readonly Corner[]) =>
  Math.abs(corners.reduce((sum, [x, y], n) => { const [a, b] = corners[(n + 1) % corners.length]; return sum + x * b - a * y; }, 0)) / 2;

/** How far a point is from the straight line between two others. */
export function fromLine([x, y]: Corner, [ax, ay]: Corner, [bx, by]: Corner): number {
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}
/** A corner that lies flat between its neighbours, or on one of them, is no corner any more. */
export const isFlat = (corners: readonly Corner[], n: number, reach: number) =>
  corners.length > 3 && fromLine(corners[n], corners[(n + corners.length - 1) % corners.length], corners[(n + 1) % corners.length]) < reach;
/** It lines up with another corner when it nearly does, which keeps right angles right. */
export function lineUp([x, y]: Corner, others: readonly Corner[], reach: number): Corner {
  const near = (n: number, all: number[]) => all.reduce((best, one) => (Math.abs(one - n) < Math.min(reach, best === n ? Infinity : Math.abs(best - n)) ? one : best), n);
  return [near(x, others.map((c) => c[0])), near(y, others.map((c) => c[1]))];
}
/** Moves one side straight in or out, the way it faces. */
export function moveSide(corners: readonly Corner[], n: number, [dx, dy]: Corner): Corner[] {
  const m = (n + 1) % corners.length;
  const [[ax, ay], [bx, by]] = [corners[n], corners[m]];
  const long = Math.hypot(bx - ax, by - ay) || 1;
  const [nx, ny] = [-(by - ay) / long, (bx - ax) / long];
  const by_ = Math.round((dx * nx + dy * ny) / 8) * 8;
  return corners.map(([x, y], i) => (i === n || i === m ? [x + nx * by_, y + ny * by_] : [x, y]));
}

/** Its outline, with every corner rounded as far as its sides allow. */
export function outline(corners: readonly Corner[], round: number): string {
  return `${corners.map((c, n) => {
    const [before, after] = [corners[(n + corners.length - 1) % corners.length], corners[(n + 1) % corners.length]];
    const toward = (to: Corner) => {
      const long = Math.hypot(to[0] - c[0], to[1] - c[1]) || 1;
      const r = Math.min(round, long / 2);
      return `${(c[0] + ((to[0] - c[0]) * r) / long).toFixed(1)} ${(c[1] + ((to[1] - c[1]) * r) / long).toFixed(1)}`;
    };
    const start = n ? 'L' : 'M';
    return round ? `${start}${toward(before)}Q${c[0].toFixed(1)} ${c[1].toFixed(1)} ${toward(after)}` : `${start}${c[0].toFixed(1)} ${c[1].toFixed(1)}`;
  }).join('')}Z`;
}

/** How strong the plain colour is under each kind of shading, and the pattern over it. */
export const wash = (shade: Shading = 'soft') => ({ soft: 0.3, full: 0.78, lines: 0.1, dots: 0.1, grid: 0.1, none: 0 })[shade];
export function pattern(id: string, shade: Shading | undefined, colour: string): string {
  const inside = {
    lines: [14, `<path d="M0 0V14" stroke="${colour}" stroke-width="5" opacity="0.5"/>`, ' patternTransform="rotate(45)"'],
    dots: [16, `<circle cx="8" cy="8" r="2.4" fill="${colour}" opacity="0.75"/>`, ''],
    grid: [22, `<path d="M0 0H22M0 0V22" stroke="${colour}" stroke-width="2.4" fill="none" opacity="0.55"/>`, ''],
  }[shade as 'lines' | 'dots' | 'grid'] as [number, string, string] | undefined;
  return inside ? `<pattern id="${id}" width="${inside[0]}" height="${inside[0]}" patternUnits="userSpaceOnUse"${inside[2]}>${inside[1]}</pattern>` : '';
}
