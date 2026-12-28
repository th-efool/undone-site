import { describe, expect, it } from 'vitest';
import { boundsOf, contains, containsPoint, intersects, pointsBox, unionOf } from '../geometry.js';
import { SpatialIndex, indexDoc, updateIndex } from '../spatial.js';
import { normalizeZ, paintOrder, zBetween, zOnTop } from '../order.js';
import { applyOps } from '../ops.js';
import { emptyDoc, type InkObject } from '../types.js';
import { rect } from './fixtures.js';

describe('geometry', () => {
  it('grows the bounds of a rotated object', () => {
    const box = boundsOf(rect('a', { x: 0, y: 0, w: 100, h: 100, rotation: Math.PI / 4 }));
    expect(box.w).toBeCloseTo(Math.SQRT2 * 100);
    expect(box.x + box.w / 2).toBeCloseTo(50);
  });

  it('follows points for ink, including points left of and above the origin', () => {
    const ink: InkObject = {
      ...rect('i'),
      type: 'ink',
      x: 100,
      y: 100,
      points: [[0, 0, 0.5], [-20, 30, 0.5], [40, -10, 0.5]],
      stroke: { color: '#fff', width: 2, style: 'solid', sketch: 0 },
    } as InkObject;
    expect(boundsOf(ink)).toEqual({ x: 80, y: 90, w: 60, h: 40 });
  });

  it('answers box questions', () => {
    const a = { x: 0, y: 0, w: 10, h: 10 };
    expect(intersects(a, { x: 10, y: 0, w: 5, h: 0 })).toBe(true);
    expect(intersects(a, { x: 11, y: 0, w: 5, h: 5 })).toBe(false);
    expect(contains(a, { x: 1, y: 1, w: 2, h: 2 })).toBe(true);
    expect(containsPoint(a, { x: 5, y: 11 })).toBe(false);
    expect(unionOf([a, { x: 20, y: -5, w: 1, h: 1 }])).toEqual({ x: 0, y: -5, w: 21, h: 15 });
    expect(unionOf([])).toBeNull();
    expect(pointsBox([])).toEqual({ x: 0, y: 0, w: 0, h: 0 });
  });
});

describe('SpatialIndex', () => {
  it('finds what is in view, follows moves and forgets removals', () => {
    let doc = emptyDoc();
    doc = applyOps(doc, [
      { op: 'put', object: rect('near', { x: 10, y: 10 }) },
      { op: 'put', object: rect('far', { x: 5000, y: 5000 }) },
    ]).doc;
    const index = indexDoc(doc, new SpatialIndex(256));
    const view = { x: 0, y: 0, w: 800, h: 600 };
    expect(index.query(view)).toEqual(['near']);

    const moved = applyOps(doc, [
      { op: 'patch', id: 'far', set: { x: 300, y: 300 } },
      { op: 'remove', id: 'near' },
    ]);
    updateIndex(index, moved.doc, moved.applied);
    expect(index.query(view)).toEqual(['far']);
    expect(index.has('near')).toBe(false);
    expect(index.size).toBe(1);
  });

  it('returns an object spanning many cells once, and finds huge objects anywhere', () => {
    const index = new SpatialIndex(10);
    index.set('wide', { x: 0, y: 0, w: 95, h: 5 });
    index.set('huge', { x: -1e6, y: -1e6, w: 2e6, h: 2e6 });
    expect(index.query({ x: 0, y: 0, w: 100, h: 10 }).sort()).toEqual(['huge', 'wide']);
    expect(index.query({ x: 500, y: 500, w: 1, h: 1 })).toEqual(['huge']);
    index.delete('huge');
    expect(index.query({ x: 500, y: 500, w: 1, h: 1 })).toEqual([]);
  });
});

describe('paint order', () => {
  it('sorts by z, then id, and finds room between neighbours', () => {
    const doc = applyOps(emptyDoc(), [
      { op: 'put', object: rect('b', { z: 1 }) },
      { op: 'put', object: rect('a', { z: 1 }) },
      { op: 'put', object: rect('c', { z: 0.5 }) },
    ]).doc;
    expect(paintOrder(doc).map((o) => o.id)).toEqual(['c', 'a', 'b']);
    expect(zBetween(1, 2)).toBe(1.5);
    expect(zBetween(undefined, 1)).toBe(0);
    expect(zBetween(3)).toBe(4);
    expect(zBetween()).toBe(1);
    expect(zOnTop(doc)).toBe(2);
    const renumbered = applyOps(doc, normalizeZ(doc)).doc;
    expect(paintOrder(renumbered).map((o) => [o.id, o.z])).toEqual([['c', 1], ['a', 2], ['b', 3]]);
  });
});
