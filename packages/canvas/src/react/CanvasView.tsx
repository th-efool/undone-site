import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { zOnTop } from '../core/order.js';
import type { CanvasStore } from '../core/store.js';
import type { Asset, CanvasDoc, GridMode, Vec } from '../core/types.js';
import { panCamera, pinchZoom, screenToWorld, zoomAtPoint, type Camera } from './camera.js';
import { exportToPngBlob, exportToSvgString } from './export.js';
import { GridLayer } from './GridLayer.js';
import { ObjectLayer, type BlockRenderContext } from './ObjectLayer.js';
import { PresenceOverlay, type PeerCursor } from './PresenceOverlay.js';
import { SelectionOverlay } from './SelectionOverlay.js';
import { Toolbar } from './Toolbar.js';
import { createCanvasController, pointerFromDom, type CanvasController, type ToolId, type ViewState } from './tools.js';

export function useCanvasStore(store: CanvasStore): CanvasDoc {
  return useSyncExternalStore(store.subscribe, store.getDoc, store.getDoc);
}

export interface CanvasHandle {
  fitToContent(padding?: number): void;
  exportSvg(): string;
  exportPng(scale?: number): Promise<Blob>;
  setTool(tool: ToolId): void;
  getCamera(): Camera;
  getController(): CanvasController;
}

export interface CanvasViewProps {
  store: CanvasStore;
  readOnly?: boolean;
  fitOnMount?: boolean;
  showToolbar?: boolean;
  className?: string;
  style?: React.CSSProperties;
  canvasRef?: React.Ref<CanvasHandle>;
  peers?: readonly PeerCursor[];
  renderBlock?: (ctx: BlockRenderContext) => React.ReactNode;
  onAssetUpload?: (file: File) => Promise<{ asset: Asset; width?: number; height?: number }>;
  onError?: (message: string) => void;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

function isMediaFile(file: File): boolean {
  const mime = file.type.toLowerCase();
  return (
    mime.startsWith('image/') ||
    mime.startsWith('video/') ||
    mime.startsWith('audio/') ||
    /\.(gif|apng|svg|webp|png|jpe?g|mp4|webm|mp3|wav)$/i.test(file.name)
  );
}

export const CanvasView: React.FC<CanvasViewProps> = ({
  store,
  readOnly = false,
  fitOnMount = false,
  showToolbar,
  className,
  style,
  canvasRef,
  peers,
  renderBlock,
  onAssetUpload,
  onError,
}) => {
  const doc = useCanvasStore(store);
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<{ w: number; h: number }>({ w: 800, h: 600 });
  const fittedRef = useRef(false);
  const rightDragMovedRef = useRef(false);
  const activeTouchesRef = useRef<Map<number, Vec>>(new Map());
  const lastMouseRef = useRef<Vec>({ x: 400, y: 300 });
  const justEnteredEditRef = useRef(false);

  const controller = useMemo(
    () => createCanvasController(store, { readOnly }),
    [store], // readOnly synced below without recreating controller
  );

  useEffect(() => {
    controller.setReadOnly(readOnly);
  }, [controller, readOnly]);

  useEffect(() => {
    controller.reconnect();
    return () => controller.destroy();
  }, [controller]);

  const [view, setView] = useState<ViewState>(() => controller.getState());
  useEffect(() => {
    setView(controller.getState());
    return controller.subscribe(setView);
  }, [controller]);

  // Observe container size
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewport({ w: rect.width, h: rect.height });
      }
    };
    updateSize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) setViewport({ w: width, h: height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Optional fit on mount once layout is ready
  useEffect(() => {
    if (!fitOnMount || fittedRef.current) return;
    if (viewport.w <= 0 || viewport.h <= 0) return;
    fittedRef.current = true;
    controller.fitToContent(viewport);
  }, [fitOnMount, viewport, controller]);

  useImperativeHandle(
    canvasRef,
    () => ({
      fitToContent: (padding = 48) => controller.fitToContent(viewport, padding),
      exportSvg: () => exportToSvgString(store.getDoc()),
      exportPng: (scale = 2) => exportToPngBlob(store.getDoc(), { scale }),
      setTool: (tool: ToolId) => controller.setTool(tool),
      getCamera: () => controller.getState().camera,
      getController: () => controller,
    }),
    [controller, store, viewport],
  );

  // Non-passive wheel listener for zoom-at-cursor and trackpad pan
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const cam = controller.getState().camera;
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect();
        const screenPt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        const factor = Math.exp(-e.deltaY * 0.005);
        controller.setCamera(zoomAtPoint(cam, screenPt, cam.zoom * factor));
      } else {
        controller.setCamera(panCamera(cam, -e.deltaX, -e.deltaY));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [controller]);

  // Scoped keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const el = containerRef.current;
      // Only handle keyboard events when focus is inside the canvas or on document.body
      if (el && target && target !== document.body && !el.contains(target)) return;
      controller.handleKeyDown({
        key: e.key,
        code: e.code,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        targetTagName: target?.tagName,
        targetIsContentEditable: Boolean(target?.isContentEditable),
        preventDefault: () => e.preventDefault(),
      });
    };
    const onKeyUp = (e: KeyboardEvent) => {
      controller.handleKeyUp({ key: e.key, code: e.code });
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [controller]);

  const insertMediaFile = useCallback(
    async (file: File, screenPt: Vec) => {
      if (readOnly) return;
      try {
        let asset: Asset;
        let width = 360;
        let height = 240;

        if (onAssetUpload) {
          const uploaded = await onAssetUpload(file);
          asset = uploaded.asset;
          if (uploaded.width) width = uploaded.width;
          if (uploaded.height) height = uploaded.height;
        } else {
          const dataUrl = await readFileAsDataUrl(file);
          const id =
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID()
              : `asset_${Math.random().toString(36).slice(2, 10)}`;
          asset = {
            id,
            mime: file.type || 'application/octet-stream',
            dataUrl,
          };
          if (asset.mime.startsWith('audio/')) {
            width = 320;
            height = 56;
          } else if (asset.mime.startsWith('video/')) {
            width = 480;
            height = 270;
          }
        }

        const cam = controller.getState().camera;
        const worldPt = screenToWorld(screenPt, cam);
        const objId =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `media_${Math.random().toString(36).slice(2, 10)}`;
        store.apply([
          { op: 'putAsset', asset },
          {
            op: 'put',
            object: {
              id: objId,
              type: 'media',
              x: worldPt.x - width / 2,
              y: worldPt.y - height / 2,
              w: width,
              h: height,
              rotation: 0,
              z: zOnTop(store.getDoc()),
              parentId: null,
              locked: false,
              opacity: 1,
              meta: {},
              assetId: asset.id,
              mime: asset.mime,
              alt: file.name,
            },
          },
        ]);
        controller.setSelection([objId]);
      } catch (err) {
        onError?.(err instanceof Error ? err.message : 'Failed to insert media.');
      }
    },
    [readOnly, onAssetUpload, controller, store, onError],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el) return;
    const prevTool = controller.getState().tool;
    const prevEditing = controller.getState().editingId;
    if (prevTool !== 'text' && !prevEditing) {
      el.focus({ preventScroll: true });
    }
    const rect = el.getBoundingClientRect();
    const screenPt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    lastMouseRef.current = screenPt;

    if (e.pointerType === 'touch') {
      activeTouchesRef.current.set(e.pointerId, screenPt);
      if (activeTouchesRef.current.size === 2) return;
    }

    if (e.button === 2) {
      rightDragMovedRef.current = false;
    }

    controller.pointerDown(
      pointerFromDom(e.clientX, e.clientY, rect, view.camera, {
        pressure: e.pressure || 0.5,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        button: e.button,
      }),
    );
    if (prevTool === 'text' && controller.getState().editingId) {
      justEnteredEditRef.current = true;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const screenPt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    lastMouseRef.current = screenPt;

    if (e.pointerType === 'touch' && activeTouchesRef.current.has(e.pointerId)) {
      const prevTouches = new Map(activeTouchesRef.current);
      activeTouchesRef.current.set(e.pointerId, screenPt);
      if (prevTouches.size === 2 && activeTouchesRef.current.size === 2) {
        const keys = [...activeTouchesRef.current.keys()];
        const pA = prevTouches.get(keys[0]!)!;
        const pB = prevTouches.get(keys[1]!)!;
        const nA = activeTouchesRef.current.get(keys[0]!)!;
        const nB = activeTouchesRef.current.get(keys[1]!)!;
        controller.setCamera(pinchZoom(controller.getState().camera, pA, pB, nA, nB));
        return;
      }
    }

    if ((e.buttons & 2) !== 0) {
      rightDragMovedRef.current = true;
    }

    controller.pointerMove(
      pointerFromDom(e.clientX, e.clientY, rect, controller.getState().camera, {
        pressure: e.pressure || 0.5,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        button: e.button,
      }),
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.delete(e.pointerId);
    }
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    controller.pointerUp(
      pointerFromDom(e.clientX, e.clientY, rect, controller.getState().camera, {
        pressure: e.pressure || 0.5,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        button: e.button,
      }),
    );
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const worldPt = screenToWorld(
      { x: e.clientX - rect.left, y: e.clientY - rect.top },
      controller.getState().camera,
    );
    controller.doubleClick(worldPt);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (readOnly) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;

    const items = e.clipboardData?.items;
    if (items) {
      for (const item of Array.from(items)) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file && isMediaFile(file)) {
            e.preventDefault();
            void insertMediaFile(file, lastMouseRef.current);
            return;
          }
        }
      }
    }

    const text = e.clipboardData?.getData('text/plain');
    if (text && text.trim()) {
      e.preventDefault();
      const worldPt = screenToWorld(lastMouseRef.current, controller.getState().camera);
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `text_${Math.random().toString(36).slice(2, 10)}`;
      store.apply([
        {
          op: 'put',
          object: {
            id,
            type: 'text',
            x: worldPt.x,
            y: worldPt.y,
            w: 280,
            h: 60,
            rotation: 0,
            z: zOnTop(store.getDoc()),
            parentId: null,
            locked: false,
            opacity: 1,
            meta: {},
            text,
            fontSize: view.style.fontSize,
            font: view.style.font,
            align: 'left',
            color: view.style.strokeColor,
          },
        },
      ]);
      controller.setSelection([id]);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (readOnly) return;
    const files = e.dataTransfer?.files;
    if (!files || files.length === 0) return;
    const el = containerRef.current;
    const rect = el ? el.getBoundingClientRect() : { left: 0, top: 0 };
    const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    for (const file of Array.from(files)) {
      if (isMediaFile(file)) {
        e.preventDefault();
        void insertMediaFile(file, pt);
        return;
      }
    }
  };

  const handleExportSvg = () => {
    const svg = exportToSvgString(store.getDoc());
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'canvas.svg';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleGridModeChange = (mode: GridMode) => {
    store.apply([{ op: 'page', set: { grid: { ...doc.page.grid, mode } } }]);
  };

  const toolbarVisible = showToolbar ?? !readOnly;
  const cursor =
    view.tool === 'hand' || view.spacePanning
      ? 'grab'
      : view.tool === 'select'
        ? 'default'
        : 'crosshair';

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      data-canvas-root="true"
      className={className}
      onPointerDown={handlePointerDown}
      onMouseDown={(e) => {
        if (justEnteredEditRef.current) {
          justEnteredEditRef.current = false;
          e.preventDefault();
        }
      }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onDoubleClick={handleDoubleClick}
      onPaste={handlePaste}
      onDragOver={(e) => {
        if (!readOnly && e.dataTransfer?.types?.includes('Files')) e.preventDefault();
      }}
      onDrop={handleDrop}
      onContextMenu={(e) => {
        if (rightDragMovedRef.current) {
          e.preventDefault();
          rightDragMovedRef.current = false;
        }
      }}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: doc.page.background,
        outline: 'none',
        touchAction: 'none',
        cursor,
        ...style,
      }}
    >
      <GridLayer page={doc.page} camera={view.camera} />
      <ObjectLayer
        doc={doc}
        index={controller.getIndex()}
        store={store}
        camera={view.camera}
        viewport={viewport}
        selection={view.selection}
        editingId={view.editingId}
        readOnly={readOnly}
        onExitEdit={() => controller.setEditing(null)}
        renderBlock={renderBlock}
      />
      <SelectionOverlay
        doc={doc}
        camera={view.camera}
        selection={view.selection}
        marquee={view.marquee}
        snapGuides={view.snapGuides}
        readOnly={readOnly}
        onStartResize={(handle, pt) => controller.startResize(handle, pt)}
        onStartRotate={(pt) => controller.startRotate(pt)}
      />
      {peers && peers.length > 0 && (
        <PresenceOverlay doc={doc} camera={view.camera} peers={peers} />
      )}
      {toolbarVisible && (
        <Toolbar
          tool={view.tool}
          style={view.style}
          gridMode={doc.page.grid.mode}
          zoom={view.camera.zoom}
          canUndo={store.canUndo()}
          canRedo={store.canRedo()}
          onSelectTool={(tool) => controller.setTool(tool)}
          onStyleChange={(patch) => controller.setStyle(patch)}
          onGridModeChange={handleGridModeChange}
          onUndo={() => store.undo()}
          onRedo={() => store.redo()}
          onZoomIn={() =>
            controller.setCamera(
              zoomAtPoint(view.camera, { x: viewport.w / 2, y: viewport.h / 2 }, view.camera.zoom * 1.25),
            )
          }
          onZoomOut={() =>
            controller.setCamera(
              zoomAtPoint(view.camera, { x: viewport.w / 2, y: viewport.h / 2 }, view.camera.zoom / 1.25),
            )
          }
          onResetZoom={() =>
            controller.setCamera(
              zoomAtPoint(view.camera, { x: viewport.w / 2, y: viewport.h / 2 }, 1),
            )
          }
          onFitContent={() => controller.fitToContent(viewport)}
          onExportSvg={handleExportSvg}
        />
      )}
    </div>
  );
};
