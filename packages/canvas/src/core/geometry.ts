import type { Box, CanvasObject, Vec } from './types.js';

/** The box around a list of points, each starting with x and y. */
export function pointsBox(points: ReadonlyArray<readonly number[]>): Box {
  if (points.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const point of points) {
    const x = point[0] ?? 0;
    const y = point[1] ?? 0;
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** The unrotated box an object occupies in page coordinates. Ink and connectors follow their points. */
export function localBox(object: CanvasObject): Box {
  if (object.type === 'ink' || object.type === 'connector') {
    const box = pointsBox(object.points);
    return { x: object.x + box.x, y: object.y + box.y, w: box.w, h: box.h };
  }
  return { x: object.x, y: object.y, w: object.w, h: object.h };
}

/** The axis-aligned box that contains the object after rotation. */
export function boundsOf(object: CanvasObject): Box {
  const box = localBox(object);
  if (!object.rotation) return box;
  const cos = Math.abs(Math.cos(object.rotation));
  const sin = Math.abs(Math.sin(object.rotation));
  const halfW = (box.w / 2) * cos + (box.h / 2) * sin;
  const halfH = (box.w / 2) * sin + (box.h / 2) * cos;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return { x: cx - halfW, y: cy - halfH, w: halfW * 2, h: halfH * 2 };
}

/** Touching edges count, so lines with no height can still be found. */
export function intersects(a: Box, b: Box): boolean {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
}

export function contains(outer: Box, inner: Box): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

export function containsPoint(box: Box, point: Vec): boolean {
  return point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h;
}

export function unionOf(boxes: Iterable<Box>): Box | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const box of boxes) {
    left = Math.min(left, box.x);
    top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.w);
    bottom = Math.max(bottom, box.y + box.h);
  }
  return left === Infinity ? null : { x: left, y: top, w: right - left, h: bottom - top };
}
