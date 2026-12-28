import { describe, expect, it } from 'vitest';
import { applyOps } from '../../core/ops.js';
import { emptyDoc } from '../../core/types.js';
import { rect } from '../../core/__tests__/fixtures.js';
import { BUILTIN_BLOCKS } from '../builtins.js';
import { createBlockRegistry } from '../registry.js';
import { docToMarkdown, docToPlainText } from '../textExport.js';

describe('docToMarkdown & docToPlainText', () => {
  it('groups frame children under headings, sorts in reading order, and extracts blocks & links', () => {
    const registry = createBlockRegistry(BUILTIN_BLOCKS);
    const doc = applyOps(emptyDoc(), [
      {
        op: 'put',
        object: {
          id: 'frame-1',
          type: 'frame',
          x: 0,
          y: 0,
          w: 600,
          h: 400,
          rotation: 0,
          z: 1,
          parentId: null,
          locked: false,
          opacity: 1,
          meta: {},
          title: 'Module 1',
        },
      },
      {
        op: 'put',
        object: {
          id: 't-inside',
          type: 'text',
          x: 20,
          y: 40,
          w: 200,
          h: 30,
          rotation: 0,
          z: 2,
          parentId: 'frame-1',
          locked: false,
          opacity: 1,
          meta: { link: 'https://undone.dev/play?chunk=1' },
          text: 'Key takeaway',
          fontSize: 18,
          font: 'sans',
          align: 'left',
          color: '#fff',
        },
      },
      {
        op: 'put',
        object: registry.createObject('note-card', {
          id: 'card-1',
          x: 20,
          y: 120,
          z: 3,
          parentId: 'frame-1',
          props: { title: 'Summary', body: 'Spaced **repetition** works.' },
        }),
      },
      {
        op: 'put',
        object: rect('shape-1', { x: 20, y: 500, label: 'Concept A' }),
      },
      {
        op: 'put',
        object: {
          id: 'unknown-blk',
          type: 'block',
          x: 20,
          y: 620,
          w: 200,
          h: 100,
          rotation: 0,
          z: 4,
          parentId: null,
          locked: false,
          opacity: 1,
          meta: {},
          blockType: 'custom:future',
          props: { title: 'Future Widget', text: 'Fallback text' },
        },
      },
      {
        op: 'put',
        object: {
          id: 'ink-1',
          type: 'ink',
          x: 300,
          y: 500,
          w: 20,
          h: 20,
          rotation: 0,
          z: 5,
          parentId: null,
          locked: false,
          opacity: 1,
          meta: {},
          points: [[0, 0, 0.5], [20, 20, 0.5]],
          stroke: { color: '#fff', width: 2, style: 'solid', sketch: 0 },
        },
      },
    ]).doc;

    const md = docToMarkdown(doc, { registry, includeMissingMediaNote: true });
    expect(md).toContain('## Module 1');
    expect(md).toContain('Key takeaway\nhttps://undone.dev/play?chunk=1');
    expect(md).toContain('### Summary\n\nSpaced **repetition** works.');
    expect(md).toContain('Concept A');
    expect(md).toContain('Future Widget\n\nFallback text');
    expect(md).toContain('_This note also has drawings or pictures that are not in this copy._');

    const plain = docToPlainText(doc, { registry });
    expect(plain).not.toContain('## ');
    expect(plain).not.toContain('**');
    expect(plain).toContain('Spaced repetition works.');
    expect(plain).not.toContain('not in this copy');
  });
});
