/**
 * Magnetic boundary anchor math and connector rerouting when bound objects move or resize.
 */
import { pointsBox } from '../core/geometry.js';
import type { Op } from '../core/ops.js';
import type { CanvasDoc, CanvasObject, ConnectorObject, Id, Vec } from '../core/types.js';

function rotatePoint(pt: Vec, center: Vec, angle: number): Vec {
  if (!angle) return pt;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
}

/** Returns the world point on `target`'s boundary facing `towards`. */
export function anchorPointOnObject(target: CanvasObject, towards: Vec): Vec {
  const cx = target.x + target.w / 2;
  const cy = target.y + target.h / 2;
  const center = { x: cx, y: cy };
  const hw = Math.max(1, target.w / 2);
  const hh = Math.max(1, target.h / 2);

  const localTowards = rotatePoint(towards, center, -target.rotation);
  const dx = localTowards.x - cx;
  const dy = localTowards.y - cy;

  if (Math.hypot(dx, dy) < 1e-6) {
    return rotatePoint({ x: cx + hw, y: cy }, center, target.rotation);
  }

  let lx = cx;
  let ly = cy;

  if (target.type === 'shape' && target.kind === 'ellipse') {
    const angle = Math.atan2(dy / hh, dx / hw);
    lx = cx + hw * Math.cos(angle);
    ly = cy + hh * Math.sin(angle);
  } else if (target.type === 'shape' && target.kind === 'diamond') {
    const denom = Math.abs(dx) / hw + Math.abs(dy) / hh;
    const t = denom > 0 ? 1 / denom : 1;
    lx = cx + dx * t;
    ly = cy + dy * t;
  } else {
    const tx = Math.abs(dx) > 1e-9 ? hw / Math.abs(dx) : Infinity;
    const ty = Math.abs(dy) > 1e-9 ? hh / Math.abs(dy) : Infinity;
    const t = Math.min(tx, ty);
    lx = cx + dx * t;
    ly = cy + dy * t;
  }

  return rotatePoint({ x: lx, y: ly }, center, target.rotation);
}

function objectCenter(obj: CanvasObject): Vec {
  return { x: obj.x + obj.w / 2, y: obj.y + obj.h / 2 };
}

/** World-space polyline points for a connector, snapping bound ends to their targets. */
export function resolveConnectorPoints(doc: CanvasDoc, conn: ConnectorObject): Array<[number, number]> {
  const worldPts: Array<[number, number]> = conn.points.map(([px, py]) => [conn.x + px, conn.y + py]);
  if (worldPts.length === 0) return worldPts;

  const startTarget = conn.start.bind ? doc.objects[conn.start.bind] : undefined;
  const endTarget = conn.end.bind ? doc.objects[conn.end.bind] : undefined;

  if (worldPts.length === 1) {
    const p0 = worldPts[0]!;
    if (startTarget) {
      const a = anchorPointOnObject(startTarget, { x: p0[0], y: p0[1] });
      worldPts[0] = [a.x, a.y];
    }
    return worldPts;
  }

  if (startTarget) {
    const nextPt = worldPts.length === 2 && endTarget ? objectCenter(endTarget) : { x: worldPts[1]![0], y: worldPts[1]![1] };
    const anchor = anchorPointOnObject(startTarget, nextPt);
    worldPts[0] = [anchor.x, anchor.y];
  }

  if (endTarget) {
    const prevIdx = worldPts.length - 2;
    const prevPt = worldPts.length === 2 && startTarget ? objectCenter(startTarget) : { x: worldPts[prevIdx]![0], y: worldPts[prevIdx]![1] };
    const anchor = anchorPointOnObject(endTarget, prevPt);
    worldPts[worldPts.length - 1] = [anchor.x, anchor.y];
  }

  return worldPts;
}

/** Builds patch ops for every connector bound to any id in `movedIds`. */
export function rerouteBoundConnectors(doc: CanvasDoc, movedIds: ReadonlySet<Id>): Op[] {
  if (movedIds.size === 0) return [];
  const ops: Op[] = [];

  for (const obj of Object.values(doc.objects)) {
    if (obj.type !== 'connector') continue;
    const sBind = obj.start.bind;
    const eBind = obj.end.bind;
    if ((!sBind || !movedIds.has(sBind)) && (!eBind || !movedIds.has(eBind))) continue;

    const worldPts = resolveConnectorPoints(doc, obj);
    if (worldPts.length === 0) continue;

    const box = pointsBox(worldPts);
    const localPts: Array<[number, number]> = worldPts.map(([wx, wy]) => [wx - box.x, wy - box.y]);

    const sameOrigin = obj.x === box.x && obj.y === box.y && obj.w === box.w && obj.h === box.h;
    const samePts =
      localPts.length === obj.points.length &&
      localPts.every((pt, i) => pt[0] === obj.points[i]?.[0] && pt[1] === obj.points[i]?.[1]);
    if (sameOrigin && samePts) continue;

    ops.push({
      op: 'patch',
      id: obj.id,
      set: {
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        points: localPts,
      },
    });
  }

  return ops;
}
