import { describe, expect, it } from 'vitest';
import { applyOps } from '../../core/ops.js';
import { emptyDoc } from '../../core/types.js';
import { parseCanvasDoc } from '../../core/validate.js';
import { rect } from '../../core/__tests__/fixtures.js';
import { mergeCanvasDocs } from '../merge.js';

describe('mergeCanvasDocs', () => {
  it('auto-merges disjoint adds, edits, and deletes with zero conflicts', () => {
    const base = applyOps(emptyDoc(), [
      { op: 'put', object: rect('shared', { x: 0 }) },
      { op: 'put', object: rect('to-delete', { x: 100 }) },
    ]).doc;

    const local = applyOps(base, [
      { op: 'put', object: rect('local-new', { x: 300 }) },
      { op: 'remove', id: 'to-delete' },
    ]).doc;

    const remote = applyOps(base, [
      { op: 'patch', id: 'shared', set: { x: 45 } },
      { op: 'put', object: rect('remote-new', { x: 500 }) },
    ]).doc;

    const result = mergeCanvasDocs(base, local, remote);
    expect(result.conflicts).toEqual([]);
    expect(result.autoMerged.sort()).toEqual(['local-new', 'remote-new', 'shared', 'to-delete']);
    expect(result.doc.objects['shared']?.x).toBe(45);
    expect(result.doc.objects['to-delete']).toBeUndefined();
    expect(result.doc.objects['local-new']).toBeDefined();
    expect(result.doc.objects['remote-new']).toBeDefined();
    expect(parseCanvasDoc(result.doc)).toEqual({ ok: true, doc: result.doc });
  });

  it('produces zero conflicts when local and remote made identical edits', () => {
    const base = applyOps(emptyDoc(), [{ op: 'put', object: rect('a', { x: 0 }) }]).doc;
    const local = applyOps(base, [{ op: 'patch', id: 'a', set: { x: 99 } }]).doc;
    const remote = applyOps(base, [{ op: 'patch', id: 'a', set: { x: 99 } }]).doc;

    const result = mergeCanvasDocs(base, local, remote);
    expect(result.conflicts).toEqual([]);
    expect(result.doc.objects.a?.x).toBe(99);
  });

  it('reports conflicts on true same-object divergence while preserving local edits and merging assets', () => {
    const base = applyOps(emptyDoc(), [{ op: 'put', object: rect('a', { x: 0 }) }]).doc;
    const local = applyOps(base, [
      { op: 'patch', id: 'a', set: { x: 10 } },
      { op: 'putAsset', asset: { id: 'f1', mime: 'image/png', hash: 'h1' } },
    ]).doc;
    const remote = applyOps(base, [
      { op: 'patch', id: 'a', set: { x: 20 } },
      { op: 'putAsset', asset: { id: 'f2', mime: 'image/gif', hash: 'h2' } },
    ]).doc;

    const result = mergeCanvasDocs(base, local, remote);
    expect(result.conflicts).toEqual(['a']);
    expect(result.doc.objects.a?.x).toBe(10);
    expect(Object.keys(result.doc.assets).sort()).toEqual(['f1', 'f2']);
  });
});
