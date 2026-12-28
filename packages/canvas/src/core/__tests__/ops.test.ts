import { describe, expect, it } from 'vitest';
import { applyOps, touchedIds, type Op } from '../ops.js';
import { emptyDoc, type CanvasDoc, type ShapeObject } from '../types.js';
import { rect } from './fixtures.js';

const withObjects = (...objects: ShapeObject[]): CanvasDoc => {
  const doc = emptyDoc();
  for (const object of objects) doc.objects[object.id] = object;
  return doc;
};

describe('applyOps', () => {
  it('applies put, patch and remove, and the inverse restores the original exactly', () => {
    const doc = withObjects(rect('a'), rect('b', { x: 10 }));
    const ops: Op[] = [
      { op: 'put', object: rect('c', { z: 3 }) },
      { op: 'patch', id: 'a', set: { x: 40, label: 'hi' } },
      { op: 'remove', id: 'b' },
      { op: 'putAsset', asset: { id: 'f1', mime: 'image/png' } },
      { op: 'page', set: { background: '#123456' } },
    ];
    const result = applyOps(doc, ops);
    expect(result.doc.objects.a).toMatchObject({ x: 40, label: 'hi' });
    expect(result.doc.objects.b).toBeUndefined();
    expect(result.doc.objects.c?.z).toBe(3);
    expect(result.doc.assets.f1?.mime).toBe('image/png');
    expect(result.doc.page.background).toBe('#123456');
    expect(result.applied).toHaveLength(5);

    const undone = applyOps(result.doc, result.inverse);
    expect(undone.doc).toEqual(doc);
  });

  it('never mutates the input document', () => {
    const doc = withObjects(rect('a'));
    const snapshot = JSON.stringify(doc);
    applyOps(doc, [{ op: 'patch', id: 'a', set: { x: 99 } }, { op: 'remove', id: 'a' }]);
    expect(JSON.stringify(doc)).toBe(snapshot);
  });

  it('ignores ops on missing targets and returns the same document when nothing changed', () => {
    const doc = withObjects(rect('a'));
    const result = applyOps(doc, [
      { op: 'patch', id: 'zzz', set: { x: 1 } },
      { op: 'remove', id: 'zzz' },
      { op: 'removeAsset', id: 'nope' },
      { op: 'patch', id: 'a', set: { x: 0 } },
      { op: 'page', set: { background: doc.page.background } },
    ]);
    expect(result.doc).toBe(doc);
    expect(result.applied).toEqual([]);
    expect(result.inverse).toEqual([]);
  });

  it('deletes a key patched to undefined and restores it on undo', () => {
    const doc = withObjects(rect('a', { meta: {} }));
    const withExtra = applyOps(doc, [{ op: 'patch', id: 'a', set: { extra: 1 } }]);
    expect((withExtra.doc.objects.a as unknown as Record<string, unknown>).extra).toBe(1);
    const back = applyOps(withExtra.doc, withExtra.inverse);
    expect('extra' in (back.doc.objects.a as object)).toBe(false);
  });

  it('refuses to patch id or type', () => {
    const doc = withObjects(rect('a'));
    expect(() => applyOps(doc, [{ op: 'patch', id: 'a', set: { type: 'text' } }])).toThrow(/type/);
    expect(() => applyOps(doc, [{ op: 'patch', id: 'a', set: { id: 'b' } }])).toThrow(/id/);
  });

  it('lists touched object ids', () => {
    const ids = touchedIds([
      { op: 'put', object: rect('a') },
      { op: 'patch', id: 'b', set: {} },
      { op: 'remove', id: 'c' },
      { op: 'putAsset', asset: { id: 'f', mime: 'x' } },
    ]);
    expect([...ids].sort()).toEqual(['a', 'b', 'c']);
  });
});
