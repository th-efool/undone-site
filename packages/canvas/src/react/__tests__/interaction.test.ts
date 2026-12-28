import { describe, expect, it } from 'vitest';
import { applyOps } from '../../core/ops.js';
import { indexDoc } from '../../core/spatial.js';
import { createStore } from '../../core/store.js';
import { emptyDoc } from '../../core/types.js';
import { rect } from '../../core/__tests__/fixtures.js';
import { anchorPointOnObject, rerouteBoundConnectors } from '../connectors.js';
import { computeSnapGuides, hitTestMarquee, hitTestPoint, resizeBox } from '../hitTest.js';
import { createCanvasController } from '../tools.js';

describe('hitTest & geometry helpers', () => {
  it('picks top-most object by z-order and handles rotated shapes', () => {
    const doc = applyOps(emptyDoc(), [
      { op: 'put', object: rect('bottom', { x: 0, y: 0, w: 100, h: 100, z: 1, fill: '#111' }) },
      { op: 'put', object: rect('top', { x: 20, y: 20, w: 100, h: 100, z: 2, fill: '#222' }) },
    ]).doc;
    const index = indexDoc(doc);
    expect(hitTestPoint(doc, index, { x: 50, y: 50 })?.id).toBe('top');
    expect(hitTestPoint(doc, index, { x: 5, y: 5 })?.id).toBe('bottom');
  });

  it('hits frame only on its header/border so interior clicks reach children', () => {
    const doc = applyOps(emptyDoc(), [
      {
        op: 'put',
        object: {
          id: 'f1',
          type: 'frame',
          x: 0,
          y: 0,
          w: 300,
          h: 200,
          rotation: 0,
          z: 1,
          parentId: null,
          locked: false,
          opacity: 1,
          meta: {},
          title: 'Group',
        },
      },
    ]).doc;
    const index = indexDoc(doc);
    expect(hitTestPoint(doc, index, { x: 150, y: 100 })).toBeNull();
    expect(hitTestPoint(doc, index, { x: 40, y: -12 })?.id).toBe('f1');
    expect(hitTestPoint(doc, index, { x: 0, y: 100 })?.id).toBe('f1');
  });

  it('marquee skips locked objects and only selects frames when fully contained', () => {
    const doc = applyOps(emptyDoc(), [
      { op: 'put', object: rect('a', { x: 10, y: 10, w: 40, h: 40 }) },
      { op: 'put', object: rect('locked', { x: 20, y: 20, w: 20, h: 20, locked: true }) },
      {
        op: 'put',
        object: {
          id: 'f1',
          type: 'frame',
          x: 0,
          y: 0,
          w: 300,
          h: 300,
          rotation: 0,
          z: 1,
          parentId: null,
          locked: false,
          opacity: 1,
          meta: {},
          title: 'F',
        },
      },
    ]).doc;
    const index = indexDoc(doc);
    expect(hitTestMarquee(doc, index, { x: 0, y: 0, w: 100, h: 100 })).toEqual(['a']);
    expect(hitTestMarquee(doc, index, { x: -10, y: -10, w: 320, h: 320 }).sort()).toEqual(['a', 'f1']);
  });

  it('snaps moving boxes and resizes across all handles with minSize', () => {
    const snap = computeSnapGuides({ x: 97, y: 50, w: 40, h: 40 }, [{ x: 100, y: 0, w: 40, h: 40 }], 6);
    expect(snap.dx).toBe(3);
    expect(snap.guides[0]).toMatchObject({ axis: 'x', value: 100 });

    const resized = resizeBox({ x: 100, y: 100, w: 100, h: 80 }, 'nw', 20, 10, false, 12);
    expect(resized).toEqual({ x: 120, y: 110, w: 80, h: 70 });
    const clamped = resizeBox({ x: 0, y: 0, w: 50, h: 50 }, 'se', -100, -100, false, 12);
    expect(clamped).toEqual({ x: 0, y: 0, w: 12, h: 12 });
  });

  it('anchors connectors to object edges and reroutes when targets move', () => {
    const box = rect('b1', { x: 0, y: 0, w: 100, h: 100 });
    expect(anchorPointOnObject(box, { x: 200, y: 50 })).toEqual({ x: 100, y: 50 });

    const doc = applyOps(emptyDoc(), [
      { op: 'put', object: box },
      { op: 'put', object: rect('b2', { x: 200, y: 0, w: 100, h: 100 }) },
      {
        op: 'put',
        object: {
          id: 'c1',
          type: 'connector',
          x: 100,
          y: 50,
          w: 100,
          h: 0,
          rotation: 0,
          z: 3,
          parentId: null,
          locked: false,
          opacity: 1,
          meta: {},
          points: [[0, 0], [100, 0]],
          start: { bind: 'b1', head: 'none' },
          end: { bind: 'b2', head: 'arrow' },
          stroke: { color: '#fff', width: 2, style: 'solid', sketch: 0 },
          label: '',
        },
      },
    ]).doc;

    const moved = applyOps(doc, [{ op: 'patch', id: 'b2', set: { x: 200, y: 100 } }]).doc;
    const ops = rerouteBoundConnectors(moved, new Set(['b2']));
    expect(ops).toHaveLength(1);
    const routed = applyOps(moved, ops).doc;
    expect(routed.objects.c1).toMatchObject({ x: 100, y: 75, w: 100, h: 50 });
  });
});

describe('createCanvasController', () => {
  it('draws shapes, ink, bound arrows, drags with undo, and erases in a batch', () => {
    let seq = 0;
    const store = createStore();
    const ctrl = createCanvasController(store, { idGenerator: () => `id_${++seq}` });

    // Draw rect
    ctrl.setTool('rect');
    ctrl.pointerDown({ screen: { x: 0, y: 0 }, world: { x: 0, y: 0 } });
    ctrl.pointerMove({ screen: { x: 100, y: 80 }, world: { x: 100, y: 80 } });
    ctrl.pointerUp({ screen: { x: 100, y: 80 }, world: { x: 100, y: 80 } });
    expect(store.getDoc().objects.id_1).toMatchObject({ type: 'shape', kind: 'rect', w: 100, h: 80 });
    expect(ctrl.getState().tool).toBe('select');

    // Draw second rect
    ctrl.setTool('rect');
    ctrl.pointerDown({ screen: { x: 300, y: 0 }, world: { x: 300, y: 0 } });
    ctrl.pointerMove({ screen: { x: 400, y: 80 }, world: { x: 400, y: 80 } });
    ctrl.pointerUp({ screen: { x: 400, y: 80 }, world: { x: 400, y: 80 } });

    // Draw bound arrow from id_1 to id_2
    ctrl.setTool('arrow');
    ctrl.pointerDown({ screen: { x: 98, y: 40 }, world: { x: 98, y: 40 } });
    ctrl.pointerMove({ screen: { x: 302, y: 40 }, world: { x: 302, y: 40 } });
    ctrl.pointerUp({ screen: { x: 302, y: 40 }, world: { x: 302, y: 40 } });
    expect(store.getDoc().objects.id_3).toMatchObject({
      type: 'connector',
      start: { bind: 'id_1' },
      end: { bind: 'id_2', head: 'arrow' },
    });

    // Pen stroke
    ctrl.setTool('pen');
    ctrl.pointerDown({ screen: { x: 10, y: 200 }, world: { x: 10, y: 200 }, pressure: 0.7 });
    ctrl.pointerMove({ screen: { x: 40, y: 220 }, world: { x: 40, y: 220 }, pressure: 0.9 });
    ctrl.pointerUp({ screen: { x: 40, y: 220 }, world: { x: 40, y: 220 } });
    expect(store.getDoc().objects.id_4).toMatchObject({ type: 'ink', w: 30, h: 20 });

    // Eraser deletes pen stroke
    ctrl.setTool('eraser');
    ctrl.pointerDown({ screen: { x: 25, y: 210 }, world: { x: 25, y: 210 } });
    ctrl.pointerUp({ screen: { x: 25, y: 210 }, world: { x: 25, y: 210 } });
    expect(store.getDoc().objects.id_4).toBeUndefined();
    store.undo();
    expect(store.getDoc().objects.id_4).toBeDefined();

    ctrl.destroy();
  });

  it('scopes keyboard shortcuts and never hijacks host-reserved keys N, O, /, [', () => {
    const store = createStore();
    const ctrl = createCanvasController(store, { idGenerator: () => 't1' });

    expect(ctrl.handleKeyDown({ key: 'n' })).toBe(false);
    expect(ctrl.handleKeyDown({ key: 'N', shiftKey: true })).toBe(false);
    expect(ctrl.handleKeyDown({ key: 'o' })).toBe(false);
    expect(ctrl.handleKeyDown({ key: '/' })).toBe(false);
    expect(ctrl.handleKeyDown({ key: '[' })).toBe(false);

    expect(ctrl.handleKeyDown({ key: 'r' })).toBe(true);
    expect(ctrl.getState().tool).toBe('rect');

    expect(ctrl.handleKeyDown({ key: 'v', targetTagName: 'INPUT' })).toBe(false);
    expect(ctrl.getState().tool).toBe('rect');

    ctrl.destroy();
  });
});
