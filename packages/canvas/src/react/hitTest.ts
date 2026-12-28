/**
 * Point hit-testing, marquee selection, resize math, and alignment snap guides.
 */
import { boundsOf, contains, containsPoint, intersects, localBox } from '../core/geometry.js';
import { paintOrder } from '../core/order.js';
import type { SpatialIndex } from '../core/spatial.js';
import type { Box, CanvasDoc, CanvasObject, Id, Vec } from '../core/types.js';
import { resolveConnectorPoints } from './connectors.js';

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface SnapGuide {
  axis: 'x' | 'y';
  value: number;
  from: number;
  to: number;
}

function unrotatePoint(pt: Vec, box: Box, rotation: number): Vec {
  if (!rotation) return pt;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const cos = Math.cos(-rotation);
  const sin = Math.sin(-rotation);
  const dx = pt.x - cx;
  const dy = pt.y - cy;
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  };
}

function distToSegment(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function hitPolyline(pt: Vec, pts: ReadonlyArray<readonly number[]>, threshold: number): boolean {
  if (pts.length === 0) return false;
  if (pts.length === 1) {
    return Math.hypot(pt.x - (pts[0]![0] ?? 0), pt.y - (pts[0]![1] ?? 0)) <= threshold;
  }
  for (let i = 1; i < pts.length; i += 1) {
    const a = { x: pts[i - 1]![0] ?? 0, y: pts[i - 1]![1] ?? 0 };
    const b = { x: pts[i]![0] ?? 0, y: pts[i]![1] ?? 0 };
    if (distToSegment(pt, a, b) <= threshold) return true;
  }
  return false;
}

export function hitTestObject(
  doc: CanvasDoc,
  obj: CanvasObject,
  worldPt: Vec,
  tolerance = 6,
): boolean {
  if (obj.type === 'connector') {
    const worldPts = resolveConnectorPoints(doc, obj);
    return hitPolyline(worldPt, worldPts, Math.max(tolerance, obj.stroke.width / 2 + 4));
  }

  if (obj.type === 'ink') {
    const box = localBox(obj);
    const pt = unrotatePoint(worldPt, box, obj.rotation);
    const worldPts = obj.points.map(([px, py]) => [obj.x + px, obj.y + py] as const);
    return hitPolyline(pt, worldPts, Math.max(tolerance, obj.stroke.width / 2 + 4));
  }

  const box = { x: obj.x, y: obj.y, w: obj.w, h: obj.h };
  const pt = unrotatePoint(worldPt, box, obj.rotation);

  if (obj.type === 'frame') {
    // Frame header bar sits at the top edge (-28..0) or border within tolerance
    const headerHit =
      pt.x >= box.x &&
      pt.x <= box.x + Math.min(240, Math.max(80, box.w)) &&
      pt.y >= box.y - 28 &&
      pt.y <= box.y + 4;
    if (headerHit) return true;
    const onHorizontalBorder =
      pt.x >= box.x - tolerance &&
      pt.x <= box.x + box.w + tolerance &&
      (Math.abs(pt.y - box.y) <= tolerance || Math.abs(pt.y - (box.y + box.h)) <= tolerance);
    const onVerticalBorder =
      pt.y >= box.y - tolerance &&
      pt.y <= box.y + box.h + tolerance &&
      (Math.abs(pt.x - box.x) <= tolerance || Math.abs(pt.x - (box.x + box.w)) <= tolerance);
    return onHorizontalBorder || onVerticalBorder;
  }

  if (obj.type === 'shape') {
    const hw = Math.max(1, box.w / 2);
    const hh = Math.max(1, box.h / 2);
    const cx = box.x + hw;
    const cy = box.y + hh;
    const nx = Math.abs(pt.x - cx) / hw;
    const ny = Math.abs(pt.y - cy) / hh;

    if (obj.kind === 'ellipse') {
      const norm = Math.hypot(nx, ny);
      if (obj.fill) return norm <= 1 + tolerance / Math.min(hw, hh);
      const edgeTol = Math.max(tolerance, obj.stroke.width / 2 + 3) / Math.min(hw, hh);
      return Math.abs(norm - 1) <= edgeTol || (Boolean(obj.label) && norm <= 0.65);
    }

    if (obj.kind === 'diamond') {
      const norm = nx + ny;
      if (obj.fill) return norm <= 1 + tolerance / Math.min(hw, hh);
      const edgeTol = Math.max(tolerance, obj.stroke.width / 2 + 3) / Math.min(hw, hh);
      return Math.abs(norm - 1) <= edgeTol || (Boolean(obj.label) && norm <= 0.65);
    }

    // rect
    if (obj.fill || obj.label) {
      return containsPoint(
        { x: box.x - tolerance, y: box.y - tolerance, w: box.w + tolerance * 2, h: box.h + tolerance * 2 },
        pt,
      );
    }
    const edgeTol = Math.max(tolerance, obj.stroke.width / 2 + 3);
    const inOuter =
      pt.x >= box.x - edgeTol &&
      pt.x <= box.x + box.w + edgeTol &&
      pt.y >= box.y - edgeTol &&
      pt.y <= box.y + box.h + edgeTol;
    const inInner =
      pt.x > box.x + edgeTol &&
      pt.x < box.x + box.w - edgeTol &&
      pt.y > box.y + edgeTol &&
      pt.y < box.y + box.h - edgeTol;
    return inOuter && !inInner;
  }

  return containsPoint(
    { x: box.x - tolerance, y: box.y - tolerance, w: box.w + tolerance * 2, h: box.h + tolerance * 2 },
    pt,
  );
}

export function hitTestPoint(
  doc: CanvasDoc,
  index: SpatialIndex,
  worldPt: Vec,
  tolerance = 6,
): CanvasObject | null {
  const queryBox: Box = {
    x: worldPt.x - tolerance - 28,
    y: worldPt.y - tolerance - 28,
    w: (tolerance + 28) * 2,
    h: (tolerance + 28) * 2,
  };
  const candidates = new Set(index.query(queryBox));
  if (candidates.size === 0) return null;

  const ordered = paintOrder(doc);
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    const obj = ordered[i]!;
    if (!candidates.has(obj.id)) continue;
    if (hitTestObject(doc, obj, worldPt, tolerance)) return obj;
  }
  return null;
}

export function hitTestMarquee(
  doc: CanvasDoc,
  index: SpatialIndex,
  area: Box,
  mode: 'intersects' | 'contains' = 'intersects',
): Id[] {
  const ids: Id[] = [];
  for (const id of index.query(area)) {
    const obj = doc.objects[id];
    if (!obj || obj.locked) continue;
    const box = boundsOf(obj);
    if (obj.type === 'frame') {
      if (contains(area, box)) ids.push(id);
      continue;
    }
    if (mode === 'contains' ? contains(area, box) : intersects(area, box)) {
      ids.push(id);
    }
  }
  return ids;
}

export function computeSnapGuides(
  moving: Box,
  others: readonly Box[],
  threshold = 6,
): { dx: number; dy: number; guides: SnapGuide[] } {
  const mXs = [moving.x, moving.x + moving.w / 2, moving.x + moving.w];
  const mYs = [moving.y, moving.y + moving.h / 2, moving.y + moving.h];

  let bestDx = 0;
  let bestDistX = threshold + 1e-6;
  let bestXTarget = 0;
  let bestXSpan: [number, number] = [0, 0];

  let bestDy = 0;
  let bestDistY = threshold + 1e-6;
  let bestYTarget = 0;
  let bestYSpan: [number, number] = [0, 0];

  for (const other of others) {
    const oXs = [other.x, other.x + other.w / 2, other.x + other.w];
    const oYs = [other.y, other.y + other.h / 2, other.y + other.h];

    for (const mx of mXs) {
      for (const ox of oXs) {
        const dist = Math.abs(ox - mx);
        if (dist < bestDistX) {
          bestDistX = dist;
          bestDx = ox - mx;
          bestXTarget = ox;
          bestXSpan = [Math.min(moving.y, other.y), Math.max(moving.y + moving.h, other.y + other.h)];
        }
      }
    }

    for (const my of mYs) {
      for (const oy of oYs) {
        const dist = Math.abs(oy - my);
        if (dist < bestDistY) {
          bestDistY = dist;
          bestDy = oy - my;
          bestYTarget = oy;
          bestYSpan = [Math.min(moving.x, other.x), Math.max(moving.x + moving.w, other.x + other.w)];
        }
      }
    }
  }

  const guides: SnapGuide[] = [];
  if (bestDistX <= threshold) {
    guides.push({ axis: 'x', value: bestXTarget, from: bestXSpan[0] + bestDy, to: bestXSpan[1] + bestDy });
  }
  if (bestDistY <= threshold) {
    guides.push({ axis: 'y', value: bestYTarget, from: bestYSpan[0] + bestDx, to: bestYSpan[1] + bestDx });
  }

  return {
    dx: bestDistX <= threshold ? bestDx : 0,
    dy: bestDistY <= threshold ? bestDy : 0,
    guides,
  };
}

export function resizeBox(
  start: Box,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  keepAspect = false,
  minSize = 12,
): Box {
  let left = start.x;
  let top = start.y;
  let right = start.x + start.w;
  let bottom = start.y + start.h;

  if (handle.includes('w')) left = Math.min(right - minSize, start.x + dx);
  if (handle.includes('e')) right = Math.max(left + minSize, start.x + start.w + dx);
  if (handle.includes('n')) top = Math.min(bottom - minSize, start.y + dy);
  if (handle.includes('s')) bottom = Math.max(top + minSize, start.y + start.h + dy);

  let w = right - left;
  let h = bottom - top;

  if (keepAspect && start.w > 0 && start.h > 0 && handle.length === 2) {
    const aspect = start.w / start.h;
    if (w / h > aspect) {
      h = Math.max(minSize, w / aspect);
      if (handle.includes('n')) top = bottom - h;
    } else {
      w = Math.max(minSize, h * aspect);
      if (handle.includes('w')) left = right - w;
    }
  }

  return { x: left, y: top, w, h };
}
