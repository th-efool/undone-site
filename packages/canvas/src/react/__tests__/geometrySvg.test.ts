import { describe, expect, it } from 'vitest';
import { applyOps } from '../../core/ops.js';
import { emptyDoc } from '../../core/types.js';
import { rect } from '../../core/__tests__/fixtures.js';
import { exportToSvgString, xmlEscape } from '../export.js';
import {
  arrowheadPath,
  inkOutlinePath,
  shapeSvgPaths,
  sketchPolylinePath,
  strokeDasharray,
} from '../geometrySvg.js';

describe('geometrySvg', () => {
  it('handles empty, single-point, and multi-point ink strokes', () => {
    expect(inkOutlinePath([], 4)).toBe('');
    expect(inkOutlinePath([[10, 20, 0.5]], 4)).toContain('A ');
    const d = inkOutlinePath(
      [
        [0, 0, 0.2],
        [10, 5, 0.8],
        [30, 15, 0.4],
      ],
      6,
    );
    expect(d.startsWith('M ')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
  });

  it('produces deterministic sketch paths per seed and crisp paths when sketch = 0', () => {
    const pts: Array<[number, number]> = [
      [0, 0],
      [100, 0],
      [100, 50],
    ];
    const crisp = sketchPolylinePath(pts, 's1', 0, true);
    expect(crisp).toBe('M 0 0 L 100 0 L 100 50 Z');

    const a1 = sketchPolylinePath(pts, 'seed-a', 1, true);
    const a2 = sketchPolylinePath(pts, 'seed-a', 1, true);
    const b1 = sketchPolylinePath(pts, 'seed-b', 1, true);
    expect(a1).toBe(a2);
    expect(a1).not.toBe(b1);
    expect(a1).toContain('C ');
  });

  it('builds fill and stroke paths for rect, ellipse, and diamond, with double-pass at sketch = 2', () => {
    const r = shapeSvgPaths(rect('r1'));
    expect(r.strokePaths).toHaveLength(1);

    const e = shapeSvgPaths(rect('e1', { kind: 'ellipse', stroke: { color: '#fff', width: 2, style: 'solid', sketch: 2 } }));
    expect(e.strokePaths).toHaveLength(2);

    const d = shapeSvgPaths(rect('d1', { kind: 'diamond', stroke: { color: '#fff', width: 2, style: 'dashed', sketch: 1 } }));
    expect(d.fillPath).toContain('L 100 25');
    expect(strokeDasharray('dashed', 2)).toBe('8 5');
    expect(strokeDasharray('solid', 2)).toBeUndefined();
  });

  it('builds all arrowhead variants', () => {
    expect(arrowheadPath({ x: 100, y: 0 }, { x: 0, y: 0 }, 'none', 2)).toBe('');
    expect(arrowheadPath({ x: 100, y: 0 }, { x: 0, y: 0 }, 'arrow', 2)).toContain('L 100 0 L');
    expect(arrowheadPath({ x: 100, y: 0 }, { x: 0, y: 0 }, 'triangle', 2)).toContain('Z');
    expect(arrowheadPath({ x: 100, y: 0 }, { x: 0, y: 0 }, 'dot', 2)).toContain('A ');
    expect(arrowheadPath({ x: 100, y: 0 }, { x: 0, y: 0 }, 'bar', 2)).toContain('M ');
  });
});

describe('exportToSvgString', () => {
  it('escapes XML characters and exports shapes, text, connectors, and blocks cleanly', () => {
    const doc = applyOps(emptyDoc({ background: '#111111' }), [
      { op: 'put', object: rect('r1', { x: 10, y: 20, label: 'A & <B>' }) },
      {
        op: 'put',
        object: {
          id: 't1',
          type: 'text',
          x: 10,
          y: 120,
          w: 100,
          h: 30,
          rotation: 0,
          z: 2,
          parentId: null,
          locked: false,
          opacity: 1,
          meta: {},
          text: 'Line 1\nLine "2"',
          fontSize: 16,
          font: 'sans',
          align: 'left',
          color: '#ffffff',
        },
      },
      {
        op: 'put',
        object: {
          id: 'b1',
          type: 'block',
          x: 200,
          y: 20,
          w: 150,
          h: 90,
          rotation: 0,
          z: 3,
          parentId: null,
          locked: false,
          opacity: 1,
          meta: {},
          blockType: 'undone:capture',
          props: {},
        },
      },
    ]).doc;

    const svg = exportToSvgString(doc);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('fill="#111111"');
    expect(svg).toContain('A &amp; &lt;B&gt;');
    expect(svg).toContain('Line &quot;2&quot;');
    expect(svg).toContain('undone:capture');
    expect(xmlEscape(`'"<>&`)).toBe('&apos;&quot;&lt;&gt;&amp;');
  });
});
