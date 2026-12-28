/**
 * Pure interaction controller & tool state machine for @undone/canvas/react.
 * Drives selection, marquee, drag+snap, resize, rotation, drawing tools, eraser, and scoped shortcuts.
 */
import { boundsOf, contains, pointsBox, unionOf } from '../core/geometry.js';
import type { Op } from '../core/ops.js';
import { paintOrder, zBetween, zOnTop } from '../core/order.js';
import { indexDoc, SpatialIndex, updateIndex } from '../core/spatial.js';
import type { CanvasStore } from '../core/store.js';
import type {
  Box,
  CanvasDoc,
  CanvasObject,
  FontFamily,
  Id,
  InkPoint,
  StrokeStyle,
  Vec,
} from '../core/types.js';
import { DEFAULT_CAMERA, fitBounds, panCamera, screenToWorld, type Camera } from './camera.js';
import { anchorPointOnObject, rerouteBoundConnectors } from './connectors.js';
import {
  computeSnapGuides,
  hitTestMarquee,
  hitTestPoint,
  resizeBox,
  type ResizeHandle,
  type SnapGuide,
} from './hitTest.js';

export type ToolId =
  | 'select'
  | 'hand'
  | 'pen'
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'arrow'
  | 'line'
  | 'text'
  | 'frame'
  | 'eraser';

export interface ToolStyle {
  strokeColor: string;
  fillColor: string | null;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  sketch: number;
  fontSize: number;
  font: FontFamily;
  opacity: number;
}

export const DEFAULT_TOOL_STYLE: ToolStyle = {
  strokeColor: '#e9ecef',
  fillColor: null,
  strokeWidth: 2,
  strokeStyle: 'solid',
  sketch: 1,
  fontSize: 20,
  font: 'sans',
  opacity: 1,
};

export interface ViewState {
  camera: Camera;
  tool: ToolId;
  selection: ReadonlySet<Id>;
  editingId: Id | null;
  hoveredId: Id | null;
  marquee: Box | null;
  snapGuides: SnapGuide[];
  style: ToolStyle;
  spacePanning: boolean;
}

export interface PointerInput {
  screen: Vec;
  world: Vec;
  pressure?: number;
  shiftKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  button?: number;
}

export interface KeyInput {
  key: string;
  code?: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  targetTagName?: string;
  targetIsContentEditable?: boolean;
  preventDefault?: () => void;
}

export interface CanvasController {
  getState(): ViewState;
  getIndex(): SpatialIndex;
  subscribe(listener: (state: ViewState) => void): () => void;
  reconnect(): void;
  destroy(): void;
  setCamera(cam: Camera): void;
  setTool(tool: ToolId): void;
  setSelection(ids: Iterable<Id>): void;
  setEditing(id: Id | null): void;
  setStyle(patch: Partial<ToolStyle>): void;
  setReadOnly(flag: boolean): void;
  fitToContent(viewport: { w: number; h: number }, padding?: number): void;
  pointerDown(input: PointerInput): void;
  pointerMove(input: PointerInput): void;
  pointerUp(input: PointerInput): void;
  doubleClick(worldPt: Vec): void;
  startResize(handle: ResizeHandle, worldPt: Vec): void;
  startRotate(worldPt: Vec): void;
  deleteSelection(): void;
  duplicateSelection(): void;
  selectAll(): void;
  nudgeSelection(dx: number, dy: number): void;
  reorderSelection(dir: 'forward' | 'backward' | 'front' | 'back'): void;
  handleKeyDown(input: KeyInput): boolean;
  handleKeyUp(input: KeyInput): void;
}

type DragSession =
  | { kind: 'pan'; lastScreen: Vec }
  | { kind: 'marquee'; startWorld: Vec }
  | {
      kind: 'move';
      startWorld: Vec;
      moved: boolean;
      initialBoxes: Map<Id, Box>;
      initialPoints: Map<Id, Array<[number, number]>>;
      startUnion: Box;
      otherBoxes: Box[];
      movingIds: Set<Id>;
    }
  | {
      kind: 'resize';
      handle: ResizeHandle;
      startWorld: Vec;
      id: Id;
      startBox: Box;
      moved: boolean;
    }
  | {
      kind: 'rotate';
      id: Id;
      center: Vec;
      startAngle: number;
      initialRotation: number;
      moved: boolean;
    }
  | {
      kind: 'draw-shape';
      id: Id;
      startWorld: Vec;
      tool: 'rect' | 'ellipse' | 'diamond' | 'frame';
    }
  | {
      kind: 'draw-ink';
      id: Id;
      origin: Vec;
      points: InkPoint[];
    }
  | {
      kind: 'draw-connector';
      id: Id;
      startWorld: Vec;
      startBind: Id | null;
      isArrow: boolean;
    }
  | {
      kind: 'erase';
      erased: Set<Id>;
      started: boolean;
    };

const defaultIdGen = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `obj_${Math.random().toString(36).slice(2, 10)}`;

export function createCanvasController(
  store: CanvasStore,
  options: {
    initialCamera?: Camera;
    readOnly?: boolean;
    idGenerator?: () => Id;
  } = {},
): CanvasController {
  const nextId = options.idGenerator ?? defaultIdGen;
  let readOnly = options.readOnly ?? false;
  const index = indexDoc(store.getDoc());

  let state: ViewState = {
    camera: options.initialCamera ?? DEFAULT_CAMERA,
    tool: 'select',
    selection: new Set<Id>(),
    editingId: null,
    hoveredId: null,
    marquee: null,
    snapGuides: [],
    style: { ...DEFAULT_TOOL_STYLE },
    spacePanning: false,
  };

  let drag: DragSession | null = null;
  const listeners = new Set<(s: ViewState) => void>();

  const emit = () => {
    for (const fn of [...listeners]) fn(state);
  };

  const setState = (patch: Partial<ViewState>) => {
    state = { ...state, ...patch };
    emit();
  };

  let unsubStore: (() => void) | null = null;
  const attachStore = () => {
    if (unsubStore) return;
    indexDoc(store.getDoc(), index);
    unsubStore = store.subscribe((change) => {
      if (change.origin === 'load') {
        indexDoc(change.doc, index);
        setState({ selection: new Set(), editingId: null, hoveredId: null, marquee: null, snapGuides: [] });
        return;
      }
      updateIndex(index, change.doc, change.ops);
      const nextSel = new Set([...state.selection].filter((id) => Boolean(change.doc.objects[id])));
      const editingId = state.editingId && change.doc.objects[state.editingId] ? state.editingId : null;
      if (nextSel.size !== state.selection.size || editingId !== state.editingId) {
        setState({ selection: nextSel, editingId });
      }
    });
  };
  attachStore();

  const findFrameContaining = (doc: CanvasDoc, box: Box, excludeIds: ReadonlySet<Id>): Id | null => {
    const frames = paintOrder(doc).filter(
      (obj) => obj.type === 'frame' && !excludeIds.has(obj.id),
    );
    for (let i = frames.length - 1; i >= 0; i -= 1) {
      const f = frames[i]!;
      if (contains({ x: f.x, y: f.y, w: f.w, h: f.h }, box)) return f.id;
    }
    return null;
  };

  const beginMoveSelection = (worldPt: Vec) => {
    const doc = store.getDoc();
    const movingIds = new Set<Id>();
    for (const id of state.selection) {
      const obj = doc.objects[id];
      if (!obj || obj.locked) continue;
      movingIds.add(id);
      if (obj.type === 'frame') {
        for (const child of Object.values(doc.objects)) {
          if (child.parentId === id && !child.locked) movingIds.add(child.id);
        }
      }
    }
    if (movingIds.size === 0) return;

    const initialBoxes = new Map<Id, Box>();
    const initialPoints = new Map<Id, Array<[number, number]>>();
    const boxesForUnion: Box[] = [];

    for (const id of movingIds) {
      const obj = doc.objects[id]!;
      const b = { x: obj.x, y: obj.y, w: obj.w, h: obj.h };
      initialBoxes.set(id, b);
      boxesForUnion.push(boundsOf(obj));
      if (obj.type === 'connector') {
        initialPoints.set(
          id,
          obj.points.map(([px, py]) => [px, py]),
        );
      }
    }

    const startUnion = unionOf(boxesForUnion) ?? { x: 0, y: 0, w: 0, h: 0 };
    const otherBoxes = Object.values(doc.objects)
      .filter((o) => !movingIds.has(o.id) && o.type !== 'connector')
      .map(boundsOf);

    drag = {
      kind: 'move',
      startWorld: worldPt,
      moved: false,
      initialBoxes,
      initialPoints,
      startUnion,
      otherBoxes,
      movingIds,
    };
  };

  const deleteIds = (ids: ReadonlySet<Id>) => {
    const doc = store.getDoc();
    const ops: Op[] = [];
    for (const id of ids) {
      const obj = doc.objects[id];
      if (obj && !obj.locked) ops.push({ op: 'remove', id });
    }
    if (ops.length > 0) {
      store.apply(ops);
      setState({ selection: new Set(), editingId: null });
    }
  };

  return {
    getState: () => state,
    getIndex: () => index,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    reconnect() {
      attachStore();
    },
    destroy() {
      unsubStore?.();
      unsubStore = null;
      listeners.clear();
    },

    setCamera(camera) {
      setState({ camera });
    },
    setTool(tool) {
      setState({ tool, marquee: null, snapGuides: [] });
    },
    setSelection(ids) {
      setState({ selection: new Set(ids), editingId: null });
    },
    setEditing(editingId) {
      if (readOnly && editingId !== null) return;
      setState({ editingId });
    },
    setStyle(patch) {
      const style = { ...state.style, ...patch };
      setState({ style });
      if (!readOnly && state.selection.size > 0) {
        const doc = store.getDoc();
        const ops: Op[] = [];
        for (const id of state.selection) {
          const obj = doc.objects[id];
          if (!obj || obj.locked) continue;
          if (obj.type === 'shape' || obj.type === 'ink' || obj.type === 'connector') {
            ops.push({
              op: 'patch',
              id,
              set: {
                stroke: {
                  color: style.strokeColor,
                  width: style.strokeWidth,
                  style: style.strokeStyle,
                  sketch: style.sketch,
                },
                ...(obj.type === 'shape' ? { fill: style.fillColor } : {}),
                opacity: style.opacity,
              },
            });
          } else if (obj.type === 'text') {
            ops.push({
              op: 'patch',
              id,
              set: {
                color: style.strokeColor,
                fontSize: style.fontSize,
                font: style.font,
                opacity: style.opacity,
              },
            });
          }
        }
        if (ops.length > 0) store.apply(ops);
      }
    },
    setReadOnly(flag) {
      readOnly = flag;
      if (flag) {
        setState({ editingId: null, marquee: null, snapGuides: [], tool: 'select' });
      }
    },
    fitToContent(viewport, padding = 48) {
      const boxes = Object.values(store.getDoc().objects).map(boundsOf);
      const union = unionOf(boxes);
      setState({ camera: fitBounds(union, viewport, padding) });
    },

    pointerDown(input) {
      if (input.button === 2 || state.tool === 'hand' || state.spacePanning) {
        drag = { kind: 'pan', lastScreen: input.screen };
        return;
      }
      if (readOnly) {
        const hit = hitTestPoint(store.getDoc(), index, input.world);
        setState({ selection: hit ? new Set([hit.id]) : new Set() });
        return;
      }

      const doc = store.getDoc();

      if (state.tool === 'select') {
        const hit = hitTestPoint(doc, index, input.world);
        if (hit) {
          let nextSel = new Set(state.selection);
          if (input.shiftKey) {
            if (nextSel.has(hit.id)) nextSel.delete(hit.id);
            else nextSel.add(hit.id);
            setState({ selection: nextSel, editingId: null });
            return;
          }
          if (!nextSel.has(hit.id)) {
            nextSel = new Set([hit.id]);
          }
          setState({ selection: nextSel, editingId: null });
          beginMoveSelection(input.world);
          return;
        }
        setState({ selection: new Set(), editingId: null, marquee: { x: input.world.x, y: input.world.y, w: 0, h: 0 } });
        drag = { kind: 'marquee', startWorld: input.world };
        return;
      }

      if (state.tool === 'pen') {
        const id = nextId();
        const origin = { x: input.world.x, y: input.world.y };
        const pts: InkPoint[] = [[0, 0, input.pressure ?? 0.5]];
        store.apply([
          {
            op: 'put',
            object: {
              id,
              type: 'ink',
              x: origin.x,
              y: origin.y,
              w: 1,
              h: 1,
              rotation: 0,
              z: zOnTop(doc),
              parentId: null,
              locked: false,
              opacity: state.style.opacity,
              meta: {},
              points: pts,
              stroke: {
                color: state.style.strokeColor,
                width: state.style.strokeWidth,
                style: state.style.strokeStyle,
                sketch: state.style.sketch,
              },
            },
          },
        ]);
        drag = { kind: 'draw-ink', id, origin, points: pts };
        return;
      }

      if (state.tool === 'rect' || state.tool === 'ellipse' || state.tool === 'diamond' || state.tool === 'frame') {
        const id = nextId();
        const z = zOnTop(doc);
        const obj: CanvasObject =
          state.tool === 'frame'
            ? {
                id,
                type: 'frame',
                x: input.world.x,
                y: input.world.y,
                w: 1,
                h: 1,
                rotation: 0,
                z,
                parentId: null,
                locked: false,
                opacity: 1,
                meta: {},
                title: 'Frame',
              }
            : {
                id,
                type: 'shape',
                kind: state.tool,
                x: input.world.x,
                y: input.world.y,
                w: 1,
                h: 1,
                rotation: 0,
                z,
                parentId: null,
                locked: false,
                opacity: state.style.opacity,
                meta: {},
                stroke: {
                  color: state.style.strokeColor,
                  width: state.style.strokeWidth,
                  style: state.style.strokeStyle,
                  sketch: state.style.sketch,
                },
                fill: state.style.fillColor,
                label: '',
              };
        store.apply([{ op: 'put', object: obj }]);
        setState({ selection: new Set([id]), editingId: null });
        drag = { kind: 'draw-shape', id, startWorld: input.world, tool: state.tool };
        return;
      }

      if (state.tool === 'arrow' || state.tool === 'line') {
        const id = nextId();
        const hit = hitTestPoint(doc, index, input.world);
        const startBind = hit && hit.type !== 'connector' && hit.type !== 'frame' ? hit.id : null;
        const startPt = startBind && doc.objects[startBind]
          ? anchorPointOnObject(doc.objects[startBind]!, input.world)
          : input.world;
        const isArrow = state.tool === 'arrow';
        store.apply([
          {
            op: 'put',
            object: {
              id,
              type: 'connector',
              x: startPt.x,
              y: startPt.y,
              w: 1,
              h: 1,
              rotation: 0,
              z: zOnTop(doc),
              parentId: null,
              locked: false,
              opacity: state.style.opacity,
              meta: {},
              points: [[0, 0], [1, 1]],
              start: { bind: startBind, head: 'none' },
              end: { bind: null, head: isArrow ? 'arrow' : 'none' },
              stroke: {
                color: state.style.strokeColor,
                width: state.style.strokeWidth,
                style: state.style.strokeStyle,
                sketch: state.style.sketch,
              },
              label: '',
            },
          },
        ]);
        setState({ selection: new Set([id]), editingId: null });
        drag = { kind: 'draw-connector', id, startWorld: startPt, startBind, isArrow };
        return;
      }

      if (state.tool === 'text') {
        const id = nextId();
        store.apply([
          {
            op: 'put',
            object: {
              id,
              type: 'text',
              x: input.world.x,
              y: input.world.y,
              w: 220,
              h: 40,
              rotation: 0,
              z: zOnTop(doc),
              parentId: null,
              locked: false,
              opacity: state.style.opacity,
              meta: {},
              text: '',
              fontSize: state.style.fontSize,
              font: state.style.font,
              align: 'left',
              color: state.style.strokeColor,
            },
          },
        ]);
        setState({ tool: 'select', selection: new Set([id]), editingId: id });
        return;
      }

      if (state.tool === 'eraser') {
        const hit = hitTestPoint(doc, index, input.world);
        const erased = new Set<Id>();
        let started = false;
        if (hit && !hit.locked) {
          erased.add(hit.id);
          store.apply([{ op: 'remove', id: hit.id }]);
          started = true;
        }
        drag = { kind: 'erase', erased, started };
      }
    },

    pointerMove(input) {
      if (!drag) {
        const hit = hitTestPoint(store.getDoc(), index, input.world);
        const hoveredId = hit ? hit.id : null;
        if (hoveredId !== state.hoveredId) setState({ hoveredId });
        return;
      }

      if (drag.kind === 'pan') {
        const dx = input.screen.x - drag.lastScreen.x;
        const dy = input.screen.y - drag.lastScreen.y;
        drag.lastScreen = input.screen;
        setState({ camera: panCamera(state.camera, dx, dy) });
        return;
      }

      if (drag.kind === 'marquee') {
        const x = Math.min(drag.startWorld.x, input.world.x);
        const y = Math.min(drag.startWorld.y, input.world.y);
        const w = Math.abs(input.world.x - drag.startWorld.x);
        const h = Math.abs(input.world.y - drag.startWorld.y);
        const area = { x, y, w, h };
        const matched = hitTestMarquee(store.getDoc(), index, area);
        setState({ marquee: area, selection: new Set(matched) });
        return;
      }

      if (drag.kind === 'move') {
        const rawDx = input.world.x - drag.startWorld.x;
        const rawDy = input.world.y - drag.startWorld.y;
        const candidateBox: Box = {
          x: drag.startUnion.x + rawDx,
          y: drag.startUnion.y + rawDy,
          w: drag.startUnion.w,
          h: drag.startUnion.h,
        };
        const snap = input.altKey
          ? { dx: 0, dy: 0, guides: [] }
          : computeSnapGuides(candidateBox, drag.otherBoxes, 6 / state.camera.zoom);
        const dx = rawDx + snap.dx;
        const dy = rawDy + snap.dy;

        const ops: Op[] = [];
        for (const [id, box] of drag.initialBoxes) {
          ops.push({ op: 'patch', id, set: { x: box.x + dx, y: box.y + dy } });
        }
        const history = drag.moved ? 'merge' : 'push';
        store.apply(ops, { history });
        const routeOps = rerouteBoundConnectors(store.getDoc(), drag.movingIds);
        if (routeOps.length > 0) store.apply(routeOps, { history: 'merge' });
        drag.moved = true;
        setState({ snapGuides: snap.guides });
        return;
      }

      if (drag.kind === 'resize') {
        const dx = input.world.x - drag.startWorld.x;
        const dy = input.world.y - drag.startWorld.y;
        const nextBox = resizeBox(drag.startBox, drag.handle, dx, dy, Boolean(input.shiftKey), 12);
        const history = drag.moved ? 'merge' : 'push';
        store.apply(
          [{ op: 'patch', id: drag.id, set: { x: nextBox.x, y: nextBox.y, w: nextBox.w, h: nextBox.h } }],
          { history },
        );
        const routeOps = rerouteBoundConnectors(store.getDoc(), new Set([drag.id]));
        if (routeOps.length > 0) store.apply(routeOps, { history: 'merge' });
        drag.moved = true;
        return;
      }

      if (drag.kind === 'rotate') {
        const angle = Math.atan2(input.world.y - drag.center.y, input.world.x - drag.center.x);
        let nextRot = drag.initialRotation + (angle - drag.startAngle);
        if (input.shiftKey) {
          const step = Math.PI / 12; // 15 deg snap
          nextRot = Math.round(nextRot / step) * step;
        }
        const history = drag.moved ? 'merge' : 'push';
        store.apply([{ op: 'patch', id: drag.id, set: { rotation: nextRot } }], { history });
        const routeOps = rerouteBoundConnectors(store.getDoc(), new Set([drag.id]));
        if (routeOps.length > 0) store.apply(routeOps, { history: 'merge' });
        drag.moved = true;
        return;
      }

      if (drag.kind === 'draw-shape') {
        const x = Math.min(drag.startWorld.x, input.world.x);
        const y = Math.min(drag.startWorld.y, input.world.y);
        let w = Math.max(4, Math.abs(input.world.x - drag.startWorld.x));
        let h = Math.max(4, Math.abs(input.world.y - drag.startWorld.y));
        if (input.shiftKey) {
          const side = Math.max(w, h);
          w = side;
          h = side;
        }
        store.apply([{ op: 'patch', id: drag.id, set: { x, y, w, h } }], { history: 'merge' });
        return;
      }

      if (drag.kind === 'draw-ink') {
        drag.points.push([
          input.world.x - drag.origin.x,
          input.world.y - drag.origin.y,
          input.pressure ?? 0.5,
        ]);
        const box = pointsBox(drag.points);
        store.apply(
          [
            {
              op: 'patch',
              id: drag.id,
              set: {
                w: Math.max(1, box.w),
                h: Math.max(1, box.h),
                points: [...drag.points],
              },
            },
          ],
          { history: 'merge' },
        );
        return;
      }

      if (drag.kind === 'draw-connector') {
        const doc = store.getDoc();
        const hit = hitTestPoint(doc, index, input.world);
        const endBind =
          hit && hit.id !== drag.startBind && hit.type !== 'connector' && hit.type !== 'frame'
            ? hit.id
            : null;
        const endTarget = endBind ? doc.objects[endBind] : undefined;
        const endPt = endTarget ? anchorPointOnObject(endTarget, drag.startWorld) : input.world;
        const startTarget = drag.startBind ? doc.objects[drag.startBind] : undefined;
        const startPt = startTarget ? anchorPointOnObject(startTarget, endPt) : drag.startWorld;

        const worldPts: Array<[number, number]> = [
          [startPt.x, startPt.y],
          [endPt.x, endPt.y],
        ];
        const box = pointsBox(worldPts);
        const localPts: Array<[number, number]> = worldPts.map(([wx, wy]) => [wx - box.x, wy - box.y]);

        store.apply(
          [
            {
              op: 'patch',
              id: drag.id,
              set: {
                x: box.x,
                y: box.y,
                w: Math.max(1, box.w),
                h: Math.max(1, box.h),
                points: localPts,
                end: { bind: endBind, head: drag.isArrow ? 'arrow' : 'none' },
              },
            },
          ],
          { history: 'merge' },
        );
        return;
      }

      if (drag.kind === 'erase') {
        const hit = hitTestPoint(store.getDoc(), index, input.world);
        if (hit && !hit.locked && !drag.erased.has(hit.id)) {
          drag.erased.add(hit.id);
          store.apply([{ op: 'remove', id: hit.id }], { history: drag.started ? 'merge' : 'push' });
          drag.started = true;
        }
      }
    },

    pointerUp(_input) {
      if (!drag) return;
      const finished = drag;
      drag = null;

      if (finished.kind === 'marquee') {
        setState({ marquee: null });
        return;
      }

      if (finished.kind === 'move') {
        if (finished.moved) {
          const doc = store.getDoc();
          const parentOps: Op[] = [];
          for (const id of finished.movingIds) {
            const obj = doc.objects[id];
            if (!obj || obj.type === 'frame' || obj.type === 'connector') continue;
            const nextParent = findFrameContaining(doc, boundsOf(obj), finished.movingIds);
            if (nextParent !== obj.parentId) {
              parentOps.push({ op: 'patch', id, set: { parentId: nextParent } });
            }
          }
          if (parentOps.length > 0) store.apply(parentOps, { history: 'merge' });
        }
        setState({ snapGuides: [] });
        return;
      }

      if (finished.kind === 'draw-shape') {
        const obj = store.getDoc().objects[finished.id];
        if (obj && obj.w < 6 && obj.h < 6) {
          store.apply([{ op: 'patch', id: finished.id, set: { w: 120, h: 80 } }], { history: 'merge' });
        }
        setState({ tool: 'select' });
        return;
      }

      if (finished.kind === 'draw-connector') {
        setState({ tool: 'select' });
      }
    },

    doubleClick(worldPt) {
      if (readOnly) return;
      const hit = hitTestPoint(store.getDoc(), index, worldPt);
      if (!hit) return;
      if (hit.type === 'text' || hit.type === 'shape' || hit.type === 'connector' || hit.type === 'frame' || hit.type === 'block') {
        setState({ selection: new Set([hit.id]), editingId: hit.id });
      }
    },

    startResize(handle, worldPt) {
      if (readOnly || state.selection.size !== 1) return;
      const id = [...state.selection][0]!;
      const obj = store.getDoc().objects[id];
      if (!obj || obj.locked) return;
      drag = {
        kind: 'resize',
        handle,
        startWorld: worldPt,
        id,
        startBox: { x: obj.x, y: obj.y, w: obj.w, h: obj.h },
        moved: false,
      };
    },

    startRotate(worldPt) {
      if (readOnly || state.selection.size !== 1) return;
      const id = [...state.selection][0]!;
      const obj = store.getDoc().objects[id];
      if (!obj || obj.locked) return;
      const center = { x: obj.x + obj.w / 2, y: obj.y + obj.h / 2 };
      const startAngle = Math.atan2(worldPt.y - center.y, worldPt.x - center.x);
      drag = {
        kind: 'rotate',
        id,
        center,
        startAngle,
        initialRotation: obj.rotation,
        moved: false,
      };
    },

    deleteSelection() {
      if (!readOnly && state.selection.size > 0) deleteIds(state.selection);
    },

    duplicateSelection() {
      if (readOnly || state.selection.size === 0) return;
      const doc = store.getDoc();
      let topZ = zOnTop(doc);
      const ops: Op[] = [];
      const createdIds: Id[] = [];
      for (const id of state.selection) {
        const obj = doc.objects[id];
        if (!obj) continue;
        const copyId = nextId();
        createdIds.push(copyId);
        ops.push({
          op: 'put',
          object: {
            ...obj,
            id: copyId,
            x: obj.x + 24,
            y: obj.y + 24,
            z: topZ,
            locked: false,
          },
        });
        topZ += 1;
      }
      if (ops.length > 0) {
        store.apply(ops);
        setState({ selection: new Set(createdIds), editingId: null });
      }
    },

    selectAll() {
      const ids = Object.values(store.getDoc().objects)
        .filter((o) => !o.locked)
        .map((o) => o.id);
      setState({ selection: new Set(ids), editingId: null });
    },

    nudgeSelection(dx, dy) {
      if (readOnly || state.selection.size === 0) return;
      const doc = store.getDoc();
      const ops: Op[] = [];
      const moved = new Set<Id>();
      for (const id of state.selection) {
        const obj = doc.objects[id];
        if (!obj || obj.locked) continue;
        moved.add(id);
        ops.push({ op: 'patch', id, set: { x: obj.x + dx, y: obj.y + dy } });
      }
      if (ops.length > 0) {
        store.apply(ops);
        const routeOps = rerouteBoundConnectors(store.getDoc(), moved);
        if (routeOps.length > 0) store.apply(routeOps, { history: 'merge' });
      }
    },

    reorderSelection(dir) {
      if (readOnly || state.selection.size === 0) return;
      const doc = store.getDoc();
      const ordered = paintOrder(doc);
      const ops: Op[] = [];
      for (const id of state.selection) {
        const idx = ordered.findIndex((o) => o.id === id);
        if (idx < 0) continue;
        if (dir === 'front') {
          ops.push({ op: 'patch', id, set: { z: zOnTop(doc) + ops.length } });
        } else if (dir === 'back') {
          const first = ordered[0];
          ops.push({ op: 'patch', id, set: { z: zBetween(undefined, first?.z) - ops.length } });
        } else if (dir === 'forward' && idx < ordered.length - 1) {
          const next = ordered[idx + 1]!;
          const after = ordered[idx + 2];
          ops.push({ op: 'patch', id, set: { z: zBetween(next.z, after?.z) } });
        } else if (dir === 'backward' && idx > 0) {
          const prev = ordered[idx - 1]!;
          const before = ordered[idx - 2];
          ops.push({ op: 'patch', id, set: { z: zBetween(before?.z, prev.z) } });
        }
      }
      if (ops.length > 0) store.apply(ops);
    },

    handleKeyDown(input) {
      const tag = (input.targetTagName ?? '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || input.targetIsContentEditable) {
        if (input.key === 'Escape' && state.editingId) {
          input.preventDefault?.();
          setState({ editingId: null });
          return true;
        }
        return false;
      }

      if (state.editingId) {
        if (input.key === 'Escape') {
          input.preventDefault?.();
          setState({ editingId: null });
          return true;
        }
        return false;
      }

      const mod = Boolean(input.ctrlKey || input.metaKey);
      const lower = input.key.toLowerCase();

      // Host-reserved shortcuts must never be hijacked: bare N, Shift+N, O, /, bare [
      if (!mod && !input.altKey) {
        if (lower === 'n' || lower === 'o' || input.key === '/' || input.key === '[') {
          return false;
        }
      }

      if (input.key === ' ') {
        if (!state.spacePanning) setState({ spacePanning: true });
        input.preventDefault?.();
        return true;
      }

      if (input.key === 'Escape') {
        setState({ selection: new Set(), editingId: null, tool: 'select' });
        return true;
      }

      if (mod && lower === 'z') {
        input.preventDefault?.();
        if (input.shiftKey) store.redo();
        else store.undo();
        return true;
      }
      if (mod && lower === 'y') {
        input.preventDefault?.();
        store.redo();
        return true;
      }
      if (mod && lower === 'a') {
        input.preventDefault?.();
        const ids = Object.values(store.getDoc().objects)
          .filter((o) => !o.locked)
          .map((o) => o.id);
        setState({ selection: new Set(ids), editingId: null });
        return true;
      }
      if (mod && lower === 'd') {
        input.preventDefault?.();
        this.duplicateSelection();
        return true;
      }
      if (mod && input.key === '0') {
        input.preventDefault?.();
        setState({ camera: { ...state.camera, zoom: 1 } });
        return true;
      }

      if (input.altKey && input.key === '[') {
        input.preventDefault?.();
        this.reorderSelection('backward');
        return true;
      }
      if (input.altKey && input.key === ']') {
        input.preventDefault?.();
        this.reorderSelection('forward');
        return true;
      }

      if (!mod && !input.altKey) {
        if (!readOnly && input.key === 'Enter' && state.selection.size === 1) {
          const id = [...state.selection][0]!;
          const obj = store.getDoc().objects[id];
          if (
            obj &&
            !obj.locked &&
            (obj.type === 'text' || obj.type === 'shape' || obj.type === 'connector' || obj.type === 'frame' || obj.type === 'block')
          ) {
            input.preventDefault?.();
            setState({ editingId: obj.id });
            return true;
          }
        }

        if (input.key === 'Delete' || input.key === 'Backspace') {
          if (state.selection.size > 0) {
            input.preventDefault?.();
            this.deleteSelection();
            return true;
          }
          return false;
        }

        const step = input.shiftKey ? 10 : 1;
        if (input.key === 'ArrowLeft') { this.nudgeSelection(-step, 0); return true; }
        if (input.key === 'ArrowRight') { this.nudgeSelection(step, 0); return true; }
        if (input.key === 'ArrowUp') { this.nudgeSelection(0, -step); return true; }
        if (input.key === 'ArrowDown') { this.nudgeSelection(0, step); return true; }

        if (input.shiftKey && input.key === '!') {
          // Shift+1 on some keyboards
          this.fitToContent({ w: 1200, h: 800 });
          return true;
        }

        const toolMap: Record<string, ToolId> = {
          v: 'select',
          '1': 'select',
          h: 'hand',
          p: 'pen',
          r: 'rect',
          e: 'ellipse',
          d: 'diamond',
          a: 'arrow',
          l: 'line',
          t: 'text',
          f: 'frame',
          x: 'eraser',
        };
        const mapped = toolMap[lower];
        if (mapped && !input.shiftKey) {
          setState({ tool: mapped });
          return true;
        }
      }

      return false;
    },

    handleKeyUp(input) {
      if (input.key === ' ' && state.spacePanning) {
        setState({ spacePanning: false });
      }
    },
  };
}

export function pointerFromDom(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number },
  camera: Camera,
  extra: Partial<PointerInput> = {},
): PointerInput {
  const screen = { x: clientX - rect.left, y: clientY - rect.top };
  return {
    screen,
    world: screenToWorld(screen, camera),
    ...extra,
  };
}
