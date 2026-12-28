import { describe, expect, it } from 'vitest';
import { applyOps } from '@undone/canvas/core';
import { emptyDoc } from '@undone/canvas/core';
import { mergeCanvasV2Note } from '../canvasMerge';
import type { CanvasNoteData } from '../contracts';

const makeNote = (doc: ReturnType<typeof emptyDoc>): CanvasNoteData => ({
  doc: doc as unknown as Record<string, unknown>,
  elements: [],
  appState: { viewBackgroundColor: '#000000' },
  schemaVersion: 2,
});

describe('mergeCanvasV2Note', () => {
  it('auto-merges disjoint cross-device edits with zero conflicts', () => {
    const baseDoc = emptyDoc();
    const localDoc = applyOps(baseDoc, [
      {
        op: 'put',
        object: {
          id: 'desktop-card',
          type: 'block',
          x: 0,
          y: 0,
          w: 300,
          h: 150,
          rotation: 0,
          z: 1,
          parentId: null,
          locked: false,
          opacity: 1,
          meta: {},
          blockType: 'undone:flashcard',
          props: { front: 'Q', back: 'A', mastery: 'new' },
        },
      },
    ]).doc;
    const remoteDoc = applyOps(baseDoc, [
      {
        op: 'put',
        object: {
          id: 'mobile-text',
          type: 'text',
          x: 400,
          y: 0,
          w: 200,
          h: 40,
          rotation: 0,
          z: 1,
          parentId: null,
          locked: false,
          opacity: 1,
          meta: {},
          text: 'Added on Android',
          fontSize: 16,
          font: 'sans',
          align: 'left',
          color: '#fff',
        },
      },
    ]).doc;

    const result = mergeCanvasV2Note(makeNote(baseDoc), makeNote(localDoc), makeNote(remoteDoc));
    expect(result.usedV2Merge).toBe(true);
    expect(result.conflicts).toEqual([]);
    expect(result.autoMerged.sort()).toEqual(['desktop-card', 'mobile-text']);
    const mergedDoc = result.merged.doc as unknown as typeof baseDoc;
    expect(mergedDoc.objects['desktop-card']).toBeDefined();
    expect(mergedDoc.objects['mobile-text']).toBeDefined();
  });
});
