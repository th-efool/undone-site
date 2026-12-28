import { describe, expect, it } from 'vitest';
import { createStore, emptyDoc, parseCanvasDoc } from '@undone/canvas/core';
import { buildSynthesisOps, extractSelectionContext } from '../aiSynthesis';
import { UNDONE_BLOCK_REGISTRY } from '../undoneBlocks';

describe('AI Synthesis Op Compiler', () => {
  it('extracts selection bounds and semantic Markdown', () => {
    const doc = emptyDoc();
    doc.objects['b1'] = UNDONE_BLOCK_REGISTRY.createObject('undone:markdown', {
      id: 'b1',
      x: 10,
      y: 20,
      w: 300,
      h: 100,
      z: 1,
      props: { title: 'Hebbian Learning', markdown: 'Neurons that fire together wire together.' },
    });
    doc.objects['b2'] = UNDONE_BLOCK_REGISTRY.createObject('note-card', {
      id: 'b2',
      x: 500,
      y: 500,
      z: 2,
      props: { title: 'Unselected', body: 'Should be excluded' },
    });

    const ctx = extractSelectionContext(doc, new Set(['b1']));
    expect(ctx.itemCount).toBe(1);
    expect(ctx.bounds).toEqual({ x: 10, y: 20, w: 300, h: 100 });
    expect(ctx.markdown).toContain('Hebbian Learning');
    expect(ctx.markdown).not.toContain('Unselected');
  });

  it('compiles summary, flashcards, and bound concept-map ops that undo in one step', () => {
    let seq = 0;
    const idGenerator = () => `ai_${++seq}`;
    const store = createStore(emptyDoc());
    const anchor = { x: 0, y: 0, w: 300, h: 200 };

    const sum = buildSynthesisOps(
      store.getDoc(),
      { kind: 'summary', title: 'TL;DR', markdown: 'Key points' },
      anchor,
      { idGenerator },
    );
    store.apply(sum.ops);
    expect(store.getDoc().objects[sum.createdIds[0]!]).toMatchObject({
      type: 'block',
      blockType: 'undone:markdown',
      x: 364,
    });

    const cards = buildSynthesisOps(
      store.getDoc(),
      {
        kind: 'flashcards',
        cards: [
          { front: 'Q1', back: 'A1' },
          { front: 'Q2', back: 'A2', sourceChunkId: 'c1' },
        ],
      },
      anchor,
      { idGenerator },
    );
    store.apply(cards.ops);
    expect(cards.createdIds).toHaveLength(2);

    const map = buildSynthesisOps(
      store.getDoc(),
      {
        kind: 'concept-map',
        nodes: [
          { key: 'n1', label: 'Input' },
          { key: 'n2', label: 'Output' },
        ],
        edges: [{ from: 'n1', to: 'n2', label: 'trains' }],
      },
      anchor,
      { idGenerator },
    );
    store.apply(map.ops);
    expect(map.createdIds).toHaveLength(3);
    const conn = store.getDoc().objects[map.createdIds[2]!] as any;
    expect(conn.type).toBe('connector');
    expect(conn.start.bind).toBe(map.createdIds[0]);
    expect(conn.end.bind).toBe(map.createdIds[1]);
    expect(parseCanvasDoc(store.getDoc()).ok).toBe(true);

    // Single undo removes the entire concept map cleanly
    store.undo();
    expect(store.getDoc().objects[map.createdIds[0]!]).toBeUndefined();
    expect(store.getDoc().objects[map.createdIds[2]!]).toBeUndefined();
  });
});
