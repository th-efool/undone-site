/**
 * Deterministic SVG path builders for ink strokes, crisp/sketch shapes, arrowheads, and dash patterns.
 */
import type { Arrowhead, InkPoint, ShapeObject, StrokeStyle, Vec } from '../core/types.js';

const fmt = (n: number) => Number(n.toFixed(2));

/** FNV-1a 32-bit hash -> deterministic PRNG in [0, 1). */
function createRng(seed: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a closed SVG path for a pressure-sensitive freehand ink stroke.
 */
export function inkOutlinePath(points: readonly InkPoint[], width: number): string {
  if (points.length === 0) return '';
  const baseR = Math.max(0.5, width / 2);

  if (points.length === 1) {
    const [x, y, p] = points[0]!;
    const r = Math.max(0.5, baseR * (0.4 + p * 0.9));
    return `M ${fmt(x - r)} ${fmt(y)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(x + r)} ${fmt(y)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(x - r)} ${fmt(y)} Z`;
  }

  const left: Vec[] = [];
  const right: Vec[] = [];

  for (let i = 0; i < points.length; i += 1) {
    const curr = points[i]!;
    const prev = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(points.length - 1, i + 1)]!;

    let tx = next[0] - prev[0];
    let ty = next[1] - prev[1];
    const len = Math.hypot(tx, ty);
    if (len < 1e-6) {
      tx = 1;
      ty = 0;
    } else {
      tx /= len;
      ty /= len;
    }
    const nx = -ty;
    const ny = tx;

    const taper =
      i === 0 || i === points.length - 1 ? 0.45 : 1;
    const r = Math.max(0.4, baseR * (0.35 + curr[2] * 0.85) * taper);
    left.push({ x: curr[0] + nx * r, y: curr[1] + ny * r });
    right.push({ x: curr[0] - nx * r, y: curr[1] - ny * r });
  }

  const parts: string[] = [`M ${fmt(left[0]!.x)} ${fmt(left[0]!.y)}`];
  for (let i = 1; i < left.length; i += 1) {
    const p0 = left[i - 1]!;
    const p1 = left[i]!;
    const mx = (p0.x + p1.x) / 2;
    const my = (p0.y + p1.y) / 2;
    parts.push(`Q ${fmt(p0.x)} ${fmt(p0.y)} ${fmt(mx)} ${fmt(my)}`);
  }
  const lastL = left[left.length - 1]!;
  parts.push(`L ${fmt(lastL.x)} ${fmt(lastL.y)}`);

  for (let i = right.length - 1; i >= 0; i -= 1) {
    const p0 = right[i]!;
    const p1 = right[Math.max(0, i - 1)]!;
    const mx = (p0.x + p1.x) / 2;
    const my = (p0.y + p1.y) / 2;
    if (i === right.length - 1) {
      parts.push(`L ${fmt(p0.x)} ${fmt(p0.y)}`);
    } else {
      parts.push(`Q ${fmt(p0.x)} ${fmt(p0.y)} ${fmt(mx)} ${fmt(my)}`);
    }
  }
  parts.push('Z');
  return parts.join(' ');
}

function wobbleSegment(a: [number, number], b: [number, number], rand: () => number, amp: number): string {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 1) return `L ${fmt(b[0])} ${fmt(b[1])}`;
  const nx = -dy / len;
  const ny = dx / len;
  const jitter = Math.min(amp, len * 0.08);
  const c1x = a[0] + dx * 0.35 + nx * (rand() - 0.5) * 2 * jitter;
  const c1y = a[1] + dy * 0.35 + ny * (rand() - 0.5) * 2 * jitter;
  const c2x = a[0] + dx * 0.7 + nx * (rand() - 0.5) * 2 * jitter;
  const c2y = a[1] + dy * 0.7 + ny * (rand() - 0.5) * 2 * jitter;
  const ex = b[0] + (rand() - 0.5) * jitter * 0.6;
  const ey = b[1] + (rand() - 0.5) * jitter * 0.6;
  return `C ${fmt(c1x)} ${fmt(c1y)} ${fmt(c2x)} ${fmt(c2y)} ${fmt(ex)} ${fmt(ey)}`;
}

export function sketchPolylinePath(
  pts: ReadonlyArray<[number, number]>,
  seed: string,
  sketch: number,
  closed = false,
): string {
  if (pts.length === 0) return '';
  if (sketch <= 0 || pts.length === 1) {
    const [first, ...rest] = pts;
    const cmds = [`M ${fmt(first![0])} ${fmt(first![1])}`];
    for (const pt of rest) cmds.push(`L ${fmt(pt[0])} ${fmt(pt[1])}`);
    if (closed) cmds.push('Z');
    return cmds.join(' ');
  }

  const rand = createRng(seed);
  const amp = Math.max(0.8, sketch * 1.8);
  const start = pts[0]!;
  const cmds = [`M ${fmt(start[0] + (rand() - 0.5) * amp * 0.4)} ${fmt(start[1] + (rand() - 0.5) * amp * 0.4)}`];
  for (let i = 1; i < pts.length; i += 1) {
    cmds.push(wobbleSegment(pts[i - 1]!, pts[i]!, rand, amp));
  }
  if (closed && pts.length > 2) {
    cmds.push(wobbleSegment(pts[pts.length - 1]!, pts[0]!, rand, amp));
  }
  return cmds.join(' ');
}

function ellipsePath(w: number, h: number, seed: string, sketch: number): string {
  const rx = w / 2;
  const ry = h / 2;
  if (sketch <= 0) {
    return `M ${fmt(rx)} 0 A ${fmt(rx)} ${fmt(ry)} 0 1 1 ${fmt(rx)} ${fmt(h)} A ${fmt(rx)} ${fmt(ry)} 0 1 1 ${fmt(rx)} 0 Z`;
  }
  const steps = 16;
  const rand = createRng(seed);
  const amp = Math.min(sketch * 1.6, Math.min(rx, ry) * 0.12);
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    const rJitter = 1 + (rand() - 0.5) * 2 * (amp / Math.max(10, Math.min(rx, ry)));
    pts.push([rx + Math.cos(a) * rx * rJitter, ry + Math.sin(a) * ry * rJitter]);
  }
  return sketchPolylinePath(pts, seed, sketch * 0.6, true);
}

export function shapeSvgPaths(shape: ShapeObject): { fillPath: string; strokePaths: string[] } {
  const w = Math.max(1, shape.w);
  const h = Math.max(1, shape.h);
  const sketch = shape.stroke.sketch;

  if (shape.kind === 'ellipse') {
    const fillPath = ellipsePath(w, h, `${shape.id}-fill`, 0);
    if (sketch <= 0) return { fillPath, strokePaths: [fillPath] };
    const strokePaths = [ellipsePath(w, h, `${shape.id}-s1`, sketch)];
    if (sketch >= 2) strokePaths.push(ellipsePath(w, h, `${shape.id}-s2`, sketch));
    return { fillPath, strokePaths };
  }

  const pts: Array<[number, number]> =
    shape.kind === 'diamond'
      ? [
          [w / 2, 0],
          [w, h / 2],
          [w / 2, h],
          [0, h / 2],
        ]
      : [
          [0, 0],
          [w, 0],
          [w, h],
          [0, h],
        ];

  const fillPath = sketchPolylinePath(pts, `${shape.id}-fill`, 0, true);
  if (sketch <= 0) return { fillPath, strokePaths: [fillPath] };
  const strokePaths = [sketchPolylinePath(pts, `${shape.id}-s1`, sketch, true)];
  if (sketch >= 2) strokePaths.push(sketchPolylinePath(pts, `${shape.id}-s2`, sketch, true));
  return { fillPath, strokePaths };
}

export function arrowheadPath(tip: Vec, from: Vec, head: Arrowhead, strokeWidth: number): string {
  if (head === 'none') return '';
  const dx = tip.x - from.x;
  const dy = tip.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return '';
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const size = Math.max(8, strokeWidth * 4.2);

  if (head === 'dot') {
    const r = Math.max(3, strokeWidth * 1.8);
    return `M ${fmt(tip.x - r)} ${fmt(tip.y)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(tip.x + r)} ${fmt(tip.y)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(tip.x - r)} ${fmt(tip.y)} Z`;
  }

  if (head === 'bar') {
    const half = size * 0.45;
    return `M ${fmt(tip.x + nx * half)} ${fmt(tip.y + ny * half)} L ${fmt(tip.x - nx * half)} ${fmt(tip.y - ny * half)}`;
  }

  const backX = tip.x - ux * size;
  const backY = tip.y - uy * size;
  const wing = size * 0.42;
  const p1 = `${fmt(backX + nx * wing)} ${fmt(backY + ny * wing)}`;
  const p2 = `${fmt(backX - nx * wing)} ${fmt(backY - ny * wing)}`;

  if (head === 'triangle') {
    return `M ${fmt(tip.x)} ${fmt(tip.y)} L ${p1} L ${p2} Z`;
  }
  return `M ${p1} L ${fmt(tip.x)} ${fmt(tip.y)} L ${p2}`;
}

export function strokeDasharray(style: StrokeStyle, width: number): string | undefined {
  if (style === 'dashed') return `${fmt(width * 4)} ${fmt(width * 2.5)}`;
  if (style === 'dotted') return `${fmt(width * 1.2)} ${fmt(width * 2.2)}`;
  return undefined;
}
