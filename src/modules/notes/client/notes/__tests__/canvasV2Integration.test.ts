// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { emptyDoc } from '@undone/canvas/core';
import { LocalWorkspace } from '@/src/modules/notes/client/personal-workspace/local/facade';
import { canvasAdapter } from '../adapters/canvas.adapter';
import { noteToMarkdown } from '../noteCopy';
import { canvasRepository } from '../repositories/canvas.repository';

const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

describe('Canvas v2 persistence & export integration', () => {
  beforeEach(() => {
    LocalWorkspace.resetAllInstances();
    localStorage.clear();
  });

  it('persists v2 doc, strips inline asset bytes, rehydrates on load, and exports Markdown', async () => {
    const userId = 'maya';
    const ws = LocalWorkspace.getLocalWorkspace(userId);
    await ws.open({ userId });

    const doc = emptyDoc({ background: '#000000' });
    doc.assets['a1'] = { id: 'a1', mime: 'image/gif', dataUrl: GIF };
    doc.objects['m1'] = {
      id: 'm1',
      type: 'media',
      x: 10,
      y: 10,
      w: 100,
      h: 80,
      rotation: 0,
      z: 1,
      parentId: null,
      locked: false,
      opacity: 1,
      meta: {},
      assetId: 'a1',
      mime: 'image/gif',
      alt: 'clip',
    };
    doc.objects['t1'] = {
      id: 't1',
      type: 'text',
      x: 10,
      y: 120,
      w: 200,
      h: 40,
      rotation: 0,
      z: 2,
      parentId: null,
      locked: false,
      opacity: 1,
      meta: {},
      text: 'Native v2 note',
      fontSize: 18,
      font: 'sans',
      align: 'left',
      color: '#ffffff',
    };

    const receipt = await ws.saveCanvasScene(
      'note-v2',
      {
        doc: doc as unknown as Record<string, unknown>,
        elements: [],
        appState: { viewBackgroundColor: '#000000' },
        files: {},
      },
      { title: 'V2 Title' },
    );
    expect(receipt.ok).toBe(true);

    const stored = await ws.getRepository().getNote('note-v2');
    expect(stored?.contentType).toBe('canvas');
    if (stored?.contentType === 'canvas') {
      expect(stored.canvasData.schemaVersion).toBe(2);
      const storedDoc = stored.canvasData.doc as unknown as typeof doc;
      expect(storedDoc.assets['a1']?.dataUrl).toBeUndefined();
      expect(storedDoc.assets['a1']?.hash).toBeTruthy();
    }

    canvasRepository.setActiveUserId(userId);
    const loaded = await canvasRepository.load('note-v2');
    expect(loaded).not.toBeNull();
    const deserialized = canvasAdapter.deserialize(loaded!.scene);
    expect(((deserialized?.doc as unknown as typeof doc).assets['a1'])?.dataUrl).toBe(GIF);

    const md = await noteToMarkdown(
      {
        id: 'note-v2',
        notebookId: 'nb-1',
        title: 'V2 Title',
        contentType: 'canvas',
        order: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        ownerId: null,
        tags: [],
        favorite: false,
        archived: false,
      } as never,
      userId,
    );
    expect(md).toContain('# V2 Title');
    expect(md).toContain('Native v2 note');
  });

  it('includes v2 doc changes in canvasAdapter.getSceneFingerprint', () => {
    const d1 = emptyDoc();
    const d2 = emptyDoc();
    d2.objects['t1'] = {
      id: 't1',
      type: 'text',
      x: 0,
      y: 0,
      w: 100,
      h: 30,
      rotation: 0,
      z: 1,
      parentId: null,
      locked: false,
      opacity: 1,
      meta: {},
      text: 'Changed',
      fontSize: 16,
      font: 'sans',
      align: 'left',
      color: '#fff',
    };
    const f1 = canvasAdapter.getSceneFingerprint({ doc: d1 as any, elements: [], appState: { viewBackgroundColor: '#000000' }, files: {} });
    const f2 = canvasAdapter.getSceneFingerprint({ doc: d2 as any, elements: [], appState: { viewBackgroundColor: '#000000' }, files: {} });
    expect(f1).not.toBe(f2);
  });
});
