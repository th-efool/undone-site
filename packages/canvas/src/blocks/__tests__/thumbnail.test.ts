import { describe, expect, it } from 'vitest';
import { applyOps } from '../../core/ops.js';
import { emptyDoc, type InkPoint } from '../../core/types.js';
import { rect } from '../../core/__tests__/fixtures.js';
import { BUILTIN_BLOCKS } from '../builtins.js';
import { createBlockRegistry } from '../registry.js';
import { docToThumbnailSvg } from '../thumbnail.js';

describe('docToThumbnailSvg', () => {
  it('returns empty string for empty docs', () => {
    expect(docToThumbnailSvg(emptyDoc())).toBe('');
  });

  it('renders primitives, downsamples long ink strokes, and invokes custom block thumbnails', () => {
    const registry = createBlockRegistry(BUILTIN_BLOCKS);
    const manyPoints: InkPoint[] = Array.from({ length: 200 }, (_, i) => [i * 2, Math.sin(i) * 10, 0.5]);

    const doc = applyOps(emptyDoc({ background: '#09090b' }), [
      { op: 'put', object: rect('r1', { x: 0, y: 0, w: 120, h: 60 }) },
      { op: 'put', object: rect('d1', { kind: 'diamond', x: 150, y: 0, w: 80, h: 80 }) },
      {
        op: 'put',
        object: {
          id: 'ink-long',
          type: 'ink',
          x: 0,
          y: 120,
          w: 400,
          h: 20,
          rotation: 0,
          z: 3,
          parentId: null,
          locked: false,
          opacity: 1,
          meta: {},
          points: manyPoints,
          stroke: { color: '#38bdf8', width: 2, style: 'solid', sketch: 0 },
        },
      },
      {
        op: 'put',
        object: registry.createObject('note-card', {
          id: 'card-1',
          x: 0,
          y: 180,
          z: 4,
          props: { title: 'Card <A & B>', body: 'Body' },
        }),
      },
    ]).doc;

    const svg = docToThumbnailSvg(doc, { registry, background: true });
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('fill="#09090b"');
    expect(svg).toContain('<polygon ');
    expect(svg).toContain('Card &lt;A &amp; B&gt;');

    const match = svg.match(/<polyline points="([^"]+)"/);
    expect(match).not.toBeNull();
    expect(match![1]!.split(' ').length).toBeLessThanOrEqual(48);
  });
});
