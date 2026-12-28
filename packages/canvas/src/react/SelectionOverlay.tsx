import React from 'react';
import { boundsOf, unionOf } from '../core/geometry.js';
import type { Box, CanvasDoc, Id, Vec } from '../core/types.js';
import { worldToScreen, type Camera } from './camera.js';
import type { ResizeHandle, SnapGuide } from './hitTest.js';

export interface SelectionOverlayProps {
  doc: CanvasDoc;
  camera: Camera;
  selection: ReadonlySet<Id>;
  marquee: Box | null;
  snapGuides: readonly SnapGuide[];
  readOnly: boolean;
  onStartResize: (handle: ResizeHandle, worldPt: Vec) => void;
  onStartRotate: (worldPt: Vec) => void;
}

const HANDLES: Array<{ id: ResizeHandle; fx: number; fy: number; cursor: string }> = [
  { id: 'nw', fx: 0, fy: 0, cursor: 'nwse-resize' },
  { id: 'n', fx: 0.5, fy: 0, cursor: 'ns-resize' },
  { id: 'ne', fx: 1, fy: 0, cursor: 'nesw-resize' },
  { id: 'e', fx: 1, fy: 0.5, cursor: 'ew-resize' },
  { id: 'se', fx: 1, fy: 1, cursor: 'nwse-resize' },
  { id: 's', fx: 0.5, fy: 1, cursor: 'ns-resize' },
  { id: 'sw', fx: 0, fy: 1, cursor: 'nesw-resize' },
  { id: 'w', fx: 0, fy: 0.5, cursor: 'ew-resize' },
];

export const SelectionOverlay: React.FC<SelectionOverlayProps> = React.memo(function SelectionOverlay({
  doc,
  camera,
  selection,
  marquee,
  snapGuides,
  readOnly,
  onStartResize,
  onStartRotate,
}) {
  const selectedObjects = [...selection]
    .map((id) => doc.objects[id])
    .filter((obj): obj is NonNullable<typeof obj> => Boolean(obj));

  const selUnion = unionOf(selectedObjects.map(boundsOf));
  const single = selectedObjects.length === 1 ? selectedObjects[0] : null;

  const boxScreen = selUnion
    ? {
        left: selUnion.x * camera.zoom + camera.x,
        top: selUnion.y * camera.zoom + camera.y,
        width: Math.max(2, selUnion.w * camera.zoom),
        height: Math.max(2, selUnion.h * camera.zoom),
      }
    : null;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      {snapGuides.map((guide, i) => {
        if (guide.axis === 'x') {
          const sx = guide.value * camera.zoom + camera.x;
          const sy1 = guide.from * camera.zoom + camera.y;
          const sy2 = guide.to * camera.zoom + camera.y;
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: sx,
                top: Math.min(sy1, sy2),
                width: 1,
                height: Math.max(1, Math.abs(sy2 - sy1)),
                background: '#f43f5e',
              }}
            />
          );
        }
        const sy = guide.value * camera.zoom + camera.y;
        const sx1 = guide.from * camera.zoom + camera.x;
        const sx2 = guide.to * camera.zoom + camera.x;
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              top: sy,
              left: Math.min(sx1, sx2),
              height: 1,
              width: Math.max(1, Math.abs(sx2 - sx1)),
              background: '#f43f5e',
            }}
          />
        );
      })}

      {marquee && (
        <div
          data-canvas-marquee="true"
          style={{
            position: 'absolute',
            left: marquee.x * camera.zoom + camera.x,
            top: marquee.y * camera.zoom + camera.y,
            width: marquee.w * camera.zoom,
            height: marquee.h * camera.zoom,
            border: '1px solid #38bdf8',
            background: 'rgba(56, 189, 248, 0.12)',
          }}
        />
      )}

      {boxScreen && (
        <div
          data-canvas-selection="true"
          style={{
            position: 'absolute',
            left: boxScreen.left,
            top: boxScreen.top,
            width: boxScreen.width,
            height: boxScreen.height,
            border: '1.5px solid #38bdf8',
            boxSizing: 'border-box',
          }}
        >
          {single && !single.locked && !readOnly && (
            <>
              {HANDLES.map((h) => {
                const wx = selUnion!.x + selUnion!.w * h.fx;
                const wy = selUnion!.y + selUnion!.h * h.fy;
                return (
                  <div
                    key={h.id}
                    data-resize-handle={h.id}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onStartResize(h.id, { x: wx, y: wy });
                    }}
                    style={{
                      position: 'absolute',
                      left: `${h.fx * 100}%`,
                      top: `${h.fy * 100}%`,
                      width: 8,
                      height: 8,
                      marginLeft: -4,
                      marginTop: -4,
                      background: '#0f172a',
                      border: '1.5px solid #38bdf8',
                      borderRadius: 2,
                      cursor: h.cursor,
                      pointerEvents: 'auto',
                    }}
                  />
                );
              })}
              <div
                data-rotate-handle="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const center = { x: selUnion!.x + selUnion!.w / 2, y: selUnion!.y - 24 / camera.zoom };
                  const _screen = worldToScreen(center, camera);
                  void _screen;
                  onStartRotate(center);
                }}
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: -24,
                  width: 10,
                  height: 10,
                  marginLeft: -5,
                  borderRadius: '50%',
                  background: '#38bdf8',
                  cursor: 'grab',
                  pointerEvents: 'auto',
                }}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
});
