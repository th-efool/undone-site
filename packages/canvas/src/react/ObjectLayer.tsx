import React, { useEffect, useMemo, useRef } from 'react';
import { paintOrder } from '../core/order.js';
import type { SpatialIndex } from '../core/spatial.js';
import type { CanvasStore } from '../core/store.js';
import type {
  BlockObject,
  CanvasDoc,
  CanvasObject,
  FontFamily,
  Id,
} from '../core/types.js';
import { viewportBox, type Camera } from './camera.js';
import { resolveConnectorPoints } from './connectors.js';
import {
  arrowheadPath,
  inkOutlinePath,
  shapeSvgPaths,
  sketchPolylinePath,
  strokeDasharray,
} from './geometrySvg.js';

export interface BlockRenderContext {
  object: BlockObject;
  selected: boolean;
  editing: boolean;
  readOnly: boolean;
  zoom: number;
  updateProps: (patch: Record<string, unknown>) => void;
  exitEdit: () => void;
}

export interface ObjectLayerProps {
  doc: CanvasDoc;
  index: SpatialIndex;
  store: CanvasStore;
  camera: Camera;
  viewport: { w: number; h: number };
  selection: ReadonlySet<Id>;
  editingId: Id | null;
  readOnly: boolean;
  onExitEdit: () => void;
  renderBlock?: (ctx: BlockRenderContext) => React.ReactNode;
}

const FONT_CSS: Record<FontFamily, string> = {
  sans: 'system-ui, -apple-system, sans-serif',
  serif: 'Georgia, serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  hand: '"Comic Sans MS", "Bradley Hand", cursive',
};

function objectWrapperStyle(obj: CanvasObject): React.CSSProperties {
  return {
    position: 'absolute',
    left: obj.x,
    top: obj.y,
    width: Math.max(1, obj.w),
    height: Math.max(1, obj.h),
    transformOrigin: 'center center',
    transform: obj.rotation ? `rotate(${obj.rotation}rad)` : undefined,
    opacity: obj.opacity,
    pointerEvents: 'none',
    userSelect: 'none',
  };
}

function AutoFocusTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => ref.current?.focus());
    return () => cancelAnimationFrame(id);
  }, []);
  return <textarea ref={ref} {...props} />;
}

export const ObjectLayer: React.FC<ObjectLayerProps> = React.memo(function ObjectLayer({
  doc,
  index,
  store,
  camera,
  viewport,
  selection,
  editingId,
  readOnly,
  onExitEdit,
  renderBlock,
}) {
  const visibleObjects = useMemo(() => {
    const pad = 120 / Math.max(0.1, camera.zoom);
    const view = viewportBox(
      { w: Math.max(1, viewport.w), h: Math.max(1, viewport.h) },
      camera,
    );
    const area = {
      x: view.x - pad,
      y: view.y - pad,
      w: view.w + pad * 2,
      h: view.h + pad * 2,
    };
    const visibleIds = new Set(index.query(area));
    return paintOrder(doc).filter((obj) => visibleIds.has(obj.id));
  }, [doc, index, camera, viewport.w, viewport.h]);

  return (
    <div
      data-canvas-world="true"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        transformOrigin: '0 0',
        transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.zoom})`,
        willChange: 'transform',
        pointerEvents: 'none',
      }}
    >
      {visibleObjects.map((obj) => {
        const isEditing = !readOnly && editingId === obj.id;
        const isSelected = selection.has(obj.id);

        if (obj.type === 'frame') {
          return (
            <div
              key={obj.id}
              data-object-id={obj.id}
              data-object-type="frame"
              style={{
                ...objectWrapperStyle(obj),
                border: '1.5px dashed rgba(255,255,255,0.24)',
                borderRadius: 8,
                background: 'rgba(255,255,255,0.02)',
                boxSizing: 'border-box',
              }}
            >
              {isEditing ? (
                <input
                  autoFocus
                  defaultValue={obj.title}
                  onPointerDown={(e) => e.stopPropagation()}
                  onBlur={(e) => {
                    store.apply([{ op: 'patch', id: obj.id, set: { title: e.currentTarget.value } }]);
                    onExitEdit();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      store.apply([{ op: 'patch', id: obj.id, set: { title: e.currentTarget.value } }]);
                      onExitEdit();
                    }
                  }}
                  style={{
                    position: 'absolute',
                    left: 4,
                    top: -26,
                    pointerEvents: 'auto',
                    background: '#111827',
                    color: '#f8fafc',
                    border: '1px solid #38bdf8',
                    borderRadius: 4,
                    padding: '2px 6px',
                    fontSize: 13,
                  }}
                />
              ) : (
                <div
                  style={{
                    position: 'absolute',
                    left: 6,
                    top: -24,
                    color: '#94a3b8',
                    fontSize: 13,
                    fontFamily: FONT_CSS.sans,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {obj.title}
                </div>
              )}
            </div>
          );
        }

        if (obj.type === 'shape') {
          const { fillPath, strokePaths } = shapeSvgPaths(obj);
          const dash = strokeDasharray(obj.stroke.style, obj.stroke.width);
          const pad = Math.max(8, obj.stroke.width * 2);
          return (
            <div key={obj.id} data-object-id={obj.id} data-object-type="shape" style={objectWrapperStyle(obj)}>
              <svg
                width={Math.max(1, obj.w) + pad * 2}
                height={Math.max(1, obj.h) + pad * 2}
                viewBox={`${-pad} ${-pad} ${Math.max(1, obj.w) + pad * 2} ${Math.max(1, obj.h) + pad * 2}`}
                style={{ position: 'absolute', left: -pad, top: -pad, overflow: 'visible' }}
              >
                <path d={fillPath} fill={obj.fill ?? 'none'} stroke="none" />
                {strokePaths.map((d, i) => (
                  <path
                    key={i}
                    d={d}
                    fill="none"
                    stroke={obj.stroke.color}
                    strokeWidth={obj.stroke.width}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={dash}
                  />
                ))}
              </svg>
              {isEditing ? (
                <input
                  autoFocus
                  defaultValue={obj.label}
                  onPointerDown={(e) => e.stopPropagation()}
                  onBlur={(e) => {
                    store.apply([{ op: 'patch', id: obj.id, set: { label: e.currentTarget.value } }]);
                    onExitEdit();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      store.apply([{ op: 'patch', id: obj.id, set: { label: e.currentTarget.value } }]);
                      onExitEdit();
                    }
                  }}
                  style={{
                    position: 'absolute',
                    inset: 4,
                    width: 'calc(100% - 8px)',
                    height: 'calc(100% - 8px)',
                    pointerEvents: 'auto',
                    background: 'transparent',
                    color: obj.stroke.color,
                    border: 'none',
                    outline: 'none',
                    textAlign: 'center',
                    fontSize: 16,
                    fontFamily: FONT_CSS.sans,
                  }}
                />
              ) : obj.label ? (
                <div
                  style={{
                    position: 'absolute',
                    inset: 4,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    color: obj.stroke.color,
                    fontSize: 16,
                    fontFamily: FONT_CSS.sans,
                    wordBreak: 'break-word',
                  }}
                >
                  {obj.label}
                </div>
              ) : null}
            </div>
          );
        }

        if (obj.type === 'ink') {
          const d = inkOutlinePath(obj.points, obj.stroke.width);
          return (
            <div key={obj.id} data-object-id={obj.id} data-object-type="ink" style={objectWrapperStyle(obj)}>
              <svg style={{ overflow: 'visible', width: 1, height: 1 }}>
                <path d={d} fill={obj.stroke.color} />
              </svg>
            </div>
          );
        }

        if (obj.type === 'connector') {
          const pts = resolveConnectorPoints(doc, obj);
          if (pts.length < 2) return null;
          const d = sketchPolylinePath(pts, obj.id, obj.stroke.sketch, false);
          const dash = strokeDasharray(obj.stroke.style, obj.stroke.width);
          const startPt = pts[0]!;
          const nextPt = pts[1]!;
          const prevPt = pts[pts.length - 2]!;
          const endPt = pts[pts.length - 1]!;
          const startHead = arrowheadPath(
            { x: startPt[0], y: startPt[1] },
            { x: nextPt[0], y: nextPt[1] },
            obj.start.head,
            obj.stroke.width,
          );
          const endHead = arrowheadPath(
            { x: endPt[0], y: endPt[1] },
            { x: prevPt[0], y: prevPt[1] },
            obj.end.head,
            obj.stroke.width,
          );
          const mid = pts[Math.floor(pts.length / 2)]!;
          return (
            <div
              key={obj.id}
              data-object-id={obj.id}
              data-object-type="connector"
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: 1,
                height: 1,
                opacity: obj.opacity,
                pointerEvents: 'none',
              }}
            >
              <svg style={{ overflow: 'visible', width: 1, height: 1 }}>
                <path
                  d={d}
                  fill="none"
                  stroke={obj.stroke.color}
                  strokeWidth={obj.stroke.width}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={dash}
                />
                {startHead && (
                  <path
                    d={startHead}
                    fill={obj.start.head === 'triangle' || obj.start.head === 'dot' ? obj.stroke.color : 'none'}
                    stroke={obj.stroke.color}
                    strokeWidth={obj.stroke.width}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {endHead && (
                  <path
                    d={endHead}
                    fill={obj.end.head === 'triangle' || obj.end.head === 'dot' ? obj.stroke.color : 'none'}
                    stroke={obj.stroke.color}
                    strokeWidth={obj.stroke.width}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </svg>
              {isEditing ? (
                <input
                  autoFocus
                  defaultValue={obj.label}
                  onPointerDown={(e) => e.stopPropagation()}
                  onBlur={(e) => {
                    store.apply([{ op: 'patch', id: obj.id, set: { label: e.currentTarget.value } }]);
                    onExitEdit();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      store.apply([{ op: 'patch', id: obj.id, set: { label: e.currentTarget.value } }]);
                      onExitEdit();
                    }
                  }}
                  style={{
                    position: 'absolute',
                    left: mid[0] - 60,
                    top: mid[1] - 14,
                    width: 120,
                    pointerEvents: 'auto',
                    background: '#0f172a',
                    color: obj.stroke.color,
                    border: '1px solid #38bdf8',
                    borderRadius: 4,
                    textAlign: 'center',
                    fontSize: 13,
                  }}
                />
              ) : obj.label ? (
                <div
                  style={{
                    position: 'absolute',
                    left: mid[0] - 80,
                    top: mid[1] - 22,
                    width: 160,
                    textAlign: 'center',
                    color: obj.stroke.color,
                    fontSize: 14,
                    fontFamily: FONT_CSS.sans,
                  }}
                >
                  {obj.label}
                </div>
              ) : null}
            </div>
          );
        }

        if (obj.type === 'text') {
          return (
            <div key={obj.id} data-object-id={obj.id} data-object-type="text" style={objectWrapperStyle(obj)}>
              {isEditing ? (
                <AutoFocusTextarea
                  autoFocus
                  defaultValue={obj.text}
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onBlur={(e) => {
                    store.apply([{ op: 'patch', id: obj.id, set: { text: e.currentTarget.value } }]);
                    onExitEdit();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      store.apply([{ op: 'patch', id: obj.id, set: { text: e.currentTarget.value } }]);
                      onExitEdit();
                    }
                  }}
                  style={{
                    width: '100%',
                    height: '100%',
                    minHeight: obj.fontSize * 1.6,
                    pointerEvents: 'auto',
                    background: 'rgba(15, 23, 42, 0.75)',
                    color: obj.color,
                    border: '1px solid #38bdf8',
                    borderRadius: 4,
                    padding: 4,
                    fontSize: obj.fontSize,
                    fontFamily: FONT_CSS[obj.font],
                    textAlign: obj.align,
                    lineHeight: 1.25,
                    resize: 'none',
                    outline: 'none',
                  }}
                />
              ) : (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    color: obj.color,
                    fontSize: obj.fontSize,
                    fontFamily: FONT_CSS[obj.font],
                    textAlign: obj.align,
                    lineHeight: 1.25,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {obj.text}
                </div>
              )}
            </div>
          );
        }

        if (obj.type === 'media') {
          const asset = doc.assets[obj.assetId];
          const src = asset?.dataUrl;
          const isVideo = obj.mime.startsWith('video/');
          const isAudio = obj.mime.startsWith('audio/');
          return (
            <div
              key={obj.id}
              data-object-id={obj.id}
              data-object-type="media"
              style={{
                ...objectWrapperStyle(obj),
                borderRadius: 6,
                overflow: 'hidden',
                pointerEvents: isSelected && !readOnly ? 'auto' : 'none',
              }}
            >
              {!src ? (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'grid',
                    placeItems: 'center',
                    background: '#1e293b',
                    color: '#94a3b8',
                    fontSize: 12,
                    fontFamily: FONT_CSS.sans,
                  }}
                >
                  {obj.mime}
                </div>
              ) : isVideo ? (
                <video
                  src={src}
                  controls={isSelected}
                  loop
                  muted
                  playsInline
                  style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
                />
              ) : isAudio ? (
                <audio
                  src={src}
                  controls
                  style={{ width: '100%', height: '100%', display: 'block' }}
                />
              ) : (
                <img
                  src={src}
                  alt={obj.alt}
                  draggable={false}
                  style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block', pointerEvents: 'none' }}
                />
              )}
            </div>
          );
        }

        // obj.type === 'block'
        const blockCtx: BlockRenderContext = {
          object: obj,
          selected: isSelected,
          editing: isEditing,
          readOnly,
          zoom: camera.zoom,
          updateProps: (patch) => {
            if (readOnly) return;
            store.apply([
              {
                op: 'patch',
                id: obj.id,
                set: { props: { ...obj.props, ...patch } },
              },
            ]);
          },
          exitEdit: onExitEdit,
        };

        return (
          <div
            key={obj.id}
            data-object-id={obj.id}
            data-object-type="block"
            style={{
              ...objectWrapperStyle(obj),
              pointerEvents: isEditing ? 'auto' : 'none',
            }}
          >
            {renderBlock ? (
              renderBlock(blockCtx)
            ) : (
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  borderRadius: 10,
                  border: '1px solid #334155',
                  background: '#111827',
                  color: '#e2e8f0',
                  padding: 12,
                  fontSize: 13,
                  fontFamily: FONT_CSS.sans,
                  boxSizing: 'border-box',
                }}
              >
                {obj.blockType}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
});
