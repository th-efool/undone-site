import { describe, expect, it } from 'vitest';
import { fromExcalidraw } from '../index.js';
import { parseCanvasDoc } from '../../core/validate.js';

const common = {
  angle: 0,
  strokeColor: '#e9ecef',
  backgroundColor: 'transparent',
  strokeWidth: 2,
  strokeStyle: 'solid',
  roughness: 1,
  opacity: 100,
  groupIds: [],
  frameId: null,
  isDeleted: false,
  locked: false,
};

const scene = {
  elements: [
    { ...common, id: 'frame1', type: 'frame', x: -50, y: -50, width: 900, height: 700, name: 'Week 1' },
    { ...common, id: 'box', type: 'rectangle', x: 0, y: 0, width: 200, height: 80, backgroundColor: '#228be6', frameId: 'frame1' },
    { ...common, id: 'boxLabel', type: 'text', x: 10, y: 10, width: 180, height: 25, text: 'Idea', originalText: 'Idea', containerId: 'box', fontSize: 20, fontFamily: 5 },
    { ...common, id: 'note', type: 'text', x: 0, y: 200, width: 300, height: 50, text: 'wrapped\nline', originalText: 'wrapped line', fontSize: 16, fontFamily: 2, textAlign: 'center', groupIds: ['cap1'], customData: { capture: { id: 'cap1', kind: 'quote' } }, link: 'https://undone.dev/play?t=3' },
    { ...common, id: 'pen', type: 'freedraw', x: 400, y: 0, width: 30, height: 20, points: [[0, 0], [10, 5], [30, 20]], pressures: [0.2, 0.9] },
    { ...common, id: 'arrow1', type: 'arrow', x: 200, y: 40, width: 200, height: 0, points: [[0, 0], [200, 0]], startBinding: { elementId: 'box' }, endBinding: { elementId: 'gone' }, startArrowhead: null, endArrowhead: 'triangle_outline' },
    { ...common, id: 'plainArrow', type: 'arrow', x: 0, y: 300, width: 50, height: 0, points: [[0, 0], [50, 0]] },
    { ...common, id: 'pic', type: 'image', x: 0, y: 400, width: 320, height: 180, fileId: 'file1', assetMimeType: 'image/gif', angle: 0.5 },
    { ...common, id: 'orphanPic', type: 'image', x: 0, y: 600, width: 10, height: 10, fileId: 'missing', assetHash: 'abc' },
    { ...common, id: 'video', type: 'embeddable', x: 500, y: 400, width: 480, height: 270, link: 'https://youtu.be/x' },
    { ...common, id: 'trash', type: 'rectangle', x: 0, y: 0, width: 1, height: 1, isDeleted: true },
    { ...common, id: 'weird', type: 'laser', x: 0, y: 0, width: 1, height: 1 },
    { ...common, id: 'noFile', type: 'image', x: 0, y: 0, width: 1, height: 1 },
  ],
  appState: { viewBackgroundColor: '#101010', gridSize: 24, gridModeEnabled: true },
  files: {
    file1: { id: 'file1', mimeType: 'image/gif', dataURL: 'data:image/gif;base64,R0lG', created: 1 },
    unused: { id: 'unused', mimeType: 'image/png', dataURL: 'data:image/png;base64,iVBO', created: 1 },
  },
};

describe('fromExcalidraw', () => {
  const { doc, report } = fromExcalidraw(scene);

  it('produces a valid document and reports what it could not convert', () => {
    expect(parseCanvasDoc(doc)).toEqual({ ok: true, doc });
    expect(report.converted).toBe(9);
    expect(report.skipped.map((s) => s.id)).toEqual(['weird', 'noFile']);
    expect(doc.objects.trash).toBeUndefined();
    expect(doc.objects.boxLabel).toBeUndefined();
  });

  it('turns a shape with bound text into one labelled shape inside its frame', () => {
    expect(doc.objects.frame1).toMatchObject({ type: 'frame', title: 'Week 1' });
    expect(doc.objects.box).toMatchObject({ type: 'shape', kind: 'rect', fill: '#228be6', label: 'Idea', parentId: 'frame1', opacity: 1 });
  });

  it('keeps unwrapped text and host metadata', () => {
    expect(doc.objects.note).toMatchObject({
      type: 'text',
      text: 'wrapped line',
      font: 'sans',
      align: 'center',
      meta: { customData: { capture: { id: 'cap1', kind: 'quote' } }, link: 'https://undone.dev/play?t=3', groupIds: ['cap1'] },
    });
  });

  it('keeps pen pressure, defaulting where Excalidraw had none', () => {
    expect(doc.objects.pen).toMatchObject({ type: 'ink', points: [[0, 0, 0.2], [10, 5, 0.9], [30, 20, 0.5]] });
  });

  it('keeps arrow bindings that still exist and maps arrowheads', () => {
    expect(doc.objects.arrow1).toMatchObject({
      type: 'connector',
      start: { bind: 'box', head: 'none' },
      end: { bind: null, head: 'triangle' },
    });
    expect(doc.objects.plainArrow).toMatchObject({ end: { head: 'arrow' }, start: { head: 'none' } });
  });

  it('moves used files into assets and keeps media whose data is not on this device', () => {
    expect(doc.objects.pic).toMatchObject({ type: 'media', assetId: 'file1', mime: 'image/gif', rotation: 0.5 });
    expect(doc.assets).toEqual({ file1: { id: 'file1', mime: 'image/gif', dataUrl: 'data:image/gif;base64,R0lG' } });
    expect(doc.objects.orphanPic).toMatchObject({ type: 'media', assetId: 'missing', mime: 'image/png', meta: { assetHash: 'abc' } });
  });

  it('turns embeds into blocks and keeps paint order and page settings', () => {
    expect(doc.objects.video).toMatchObject({ type: 'block', blockType: 'embed', props: { url: 'https://youtu.be/x' } });
    expect(doc.objects.frame1!.z).toBeLessThan(doc.objects.video!.z);
    expect(doc.page).toEqual({ background: '#101010', grid: { mode: 'dots', size: 24 } });
  });

  it('copes with an empty or broken scene', () => {
    const empty = fromExcalidraw({ elements: [null, 3, 'x'], appState: null, files: null });
    expect(empty.report).toEqual({ converted: 0, skipped: [] });
    expect(empty.doc.page).toEqual({ background: '#000000', grid: { mode: 'dots', size: 20 } });
  });
});
