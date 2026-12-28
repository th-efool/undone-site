import type { Op } from './ops.js';
import type { CanvasDoc, CanvasObject } from './types.js';

const byPaint = (a: CanvasObject, b: CanvasObject) => a.z - b.z || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Objects bottom to top. */
export function paintOrder(doc: CanvasDoc): CanvasObject[] {
  return Object.values(doc.objects).sort(byPaint);
}

/** A z value between two neighbours; either may be missing. */
export function zBetween(below?: number, above?: number): number {
  if (below === undefined && above === undefined) return 1;
  if (below === undefined) return (above as number) - 1;
  if (above === undefined) return below + 1;
  return (below + above) / 2;
}

/** A z value above everything in the document. */
export function zOnTop(doc: CanvasDoc): number {
  let top = 0;
  for (const object of Object.values(doc.objects)) top = Math.max(top, object.z);
  return top + 1;
}

/** Patches that renumber z as 1, 2, 3… in paint order, for when repeated halving runs out of precision. */
export function normalizeZ(doc: CanvasDoc): Op[] {
  return paintOrder(doc).flatMap((object, index) =>
    object.z === index + 1 ? [] : [{ op: 'patch' as const, id: object.id, set: { z: index + 1 } }],
  );
}
