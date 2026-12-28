import { describe, expect, it } from 'vitest';
import { parseCanvasDoc } from '../validate.js';
import { emptyDoc } from '../types.js';
import { rect } from './fixtures.js';

describe('parseCanvasDoc', () => {
  it('accepts a valid document', () => {
    const doc = emptyDoc();
    doc.objects.a = rect('a');
    doc.assets.f = { id: 'f', mime: 'image/png' };
    expect(parseCanvasDoc(JSON.parse(JSON.stringify(doc)))).toEqual({ ok: true, doc });
  });

  it.each([
    ['not an object', 'x', /must be an object/],
    ['old schema', { ...emptyDoc(), schemaVersion: 1 }, /schemaVersion/],
    ['missing maps', { schemaVersion: 2 }, /required/],
    ['id mismatch', { ...emptyDoc(), objects: { b: rect('a') } }, /objects\.b: id must match/],
    ['unknown type', { ...emptyDoc(), objects: { a: { ...rect('a'), type: 'blob' } } }, /unknown type "blob"/],
    ['NaN coordinate', { ...emptyDoc(), objects: { a: { ...rect('a'), x: Number.NaN } } }, /x must be a finite number/],
    ['block without props', { ...emptyDoc(), objects: { a: { ...rect('a'), type: 'block', blockType: 'x' } } }, /props/],
    ['bad asset', { ...emptyDoc(), assets: { f: { id: 'g', mime: 'x' } } }, /assets\.f/],
    ['bad grid', { ...emptyDoc(), page: { background: '#000', grid: { mode: 'hex', size: 20 } } }, /page\.grid/],
  ])('rejects %s', (_name, input, error) => {
    const result = parseCanvasDoc(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(error);
  });
});
