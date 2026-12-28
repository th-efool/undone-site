'use client';

import type { CanvasSceneData, CanvasState } from '../types';
import styles from './NotesCanvas.module.css';
import { useMemo, useCallback, useState, useEffect, useRef } from 'react';
import { GridSettingsConfig } from './HamburgerGridControls';
import { MAX_IMAGE_FILE_BYTES } from '../types';
import { CaptureUpdateAction, restoreElements } from '@excalidraw/excalidraw';
import ExcalidrawWrapper from './ExcalidrawWrapper';
import { MediaOverlay } from './MediaOverlay';

import '../excalidraw.css';

/** A picture's own shape, at most 400 by 300. */
async function pictureFrame(dataUrl: string): Promise<{ width: number; height: number }> {
  const image = new Image();
  image.src = dataUrl;
  try { await image.decode(); } catch { /* It is still kept, in the usual frame. */ }
  const { naturalWidth: wide, naturalHeight: high } = image;
  if (!wide || !high) return { width: 400, height: 300 };
  const scale = Math.min(400 / wide, 300 / high);
  return { width: wide * scale, height: high * scale };
}

interface NotesCanvasProps {
  noteId: string;
  initialScene: CanvasSceneData | null;
  onSceneChange: (scene: any) => void;
  isReadOnly?: boolean;
  canvasStatus?: CanvasState;
  /** A change made outside this editor. `merge` turns what is on screen into what should be. */
  incoming?: {
    merge: (shown: readonly unknown[]) => unknown[];
    files: Record<string, unknown>;
    done: (applied: readonly unknown[]) => void;
  } | null;
}

export function NotesCanvas({
  noteId,
  initialScene,
  onSceneChange,
  isReadOnly = false,
  incoming,
}: NotesCanvasProps) {
  const [excalidrawAPI, setExcalidrawAPI] = useState<any>(null);

  const [gridConfig, setGridConfig] = useState<GridSettingsConfig>({
    enabled: true,
    layout: 'grid',
    lineStyle: 'dotted',
    size: 20,
    color: '#334155',
    opacity: 0.5,
  });

  const gridConfigRef = useRef(gridConfig);
  useEffect(() => { gridConfigRef.current = gridConfig; }, [gridConfig]);

  const gridOverlayRef = useRef<HTMLDivElement>(null);

  // Extract the real DB background color on mount
  const initialRealBg = useMemo(() => {
    const raw = initialScene?.appState?.viewBackgroundColor;
    return (!raw || raw === '#ffffff') ? '#000000' : raw;
  }, [initialScene]);

  const [currentBg, setCurrentBg] = useState<string>(initialRealBg);

  const [overlayElements, setOverlayElements] = useState<any[]>(() => (initialScene?.elements as any[]) || []);
  const [overlayFiles, setOverlayFiles] = useState<Record<string, any>>(() => (initialScene?.files as any) || {});
  const [overlayTransform, setOverlayTransform] = useState({
    scrollX: (initialScene?.appState?.scrollX as number) || 0,
    scrollY: (initialScene?.appState?.scrollY as number) || 0,
    zoom: ((initialScene?.appState?.zoom as any)?.value as number) || 1,
    selectedElementIds: {} as Record<string, boolean>,
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const [isLayoutReady, setIsLayoutReady] = useState<boolean>(false);

  // Defer Excalidraw initialization until container layout geometry has settled (width > 0 && height > 0)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const checkLayout = () => {
      const rect = container.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        setIsLayoutReady(true);
        return true;
      }
      return false;
    };

    if (checkLayout()) return;

    if (typeof ResizeObserver === 'undefined') {
      setIsLayoutReady(true);
      return;
    }

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          setIsLayoutReady(true);
          observer.disconnect();
          return;
        }
      }
      if (checkLayout()) {
        observer.disconnect();
      }
    });

    observer.observe(container);

    return () => {
      observer.disconnect();
    };
  }, []);
  const lastMousePos = useRef({ x: window.innerWidth / 2, y: window.innerHeight / 2 });

  // Track which file IDs Excalidraw already knows about to detect new uploads
  const knownFileIdsRef = useRef<Set<string>>(new Set());

  const initialData = useMemo(() => {
    if (!initialScene) {
      return {
        elements: [],
        appState: {
          viewBackgroundColor: "transparent",
          gridSize: gridConfig.layout === 'grid' ? gridConfig.size : null,
          gridModeEnabled: gridConfig.layout === 'grid',
          currentItemTextAlign: "left",
        },
      };
    }

    const { collaborators: _collaborators, ...restAppState } = (initialScene.appState as any) || {};
    // A note that lays itself out opens at its first heading, clear of the toolbar.
    const laidOut = (initialScene.elements as any[]).filter((el) => !el.isDeleted && (el.customData?.capture || el.customData?.captureHead));
    return {
      elements: initialScene.elements as any,
      appState: {
        ...restAppState,
        ...(laidOut.length && {
          scrollX: 40 - Math.min(...laidOut.map((el) => el.x)),
          scrollY: 130 - Math.min(...laidOut.map((el) => el.y)),
        }),
        viewBackgroundColor: "transparent",
        gridSize: gridConfig.layout === 'grid' ? gridConfig.size : null,
        gridModeEnabled: gridConfig.layout === 'grid',
        currentItemTextAlign: "left",
      },
      files: initialScene.files as any,
    };
  }, [initialScene, gridConfig]);

  // Apply grid config to Excalidraw API
  const handleGridConfigChange = useCallback((newConfig: GridSettingsConfig) => {
    setGridConfig(newConfig);
    gridConfigRef.current = newConfig;

    if (excalidrawAPI) {
      excalidrawAPI.updateScene({
        appState: {
          gridModeEnabled: newConfig.layout === 'grid',
          gridSize: newConfig.layout === 'grid' ? newConfig.size : null,
        },
      });
      // Trigger a handleChange to immediately paint the new grid
      const currentApp = excalidrawAPI.getAppState();
      if (gridOverlayRef.current) {
        paintCustomGrid(currentApp, newConfig);
      }
    }
  }, [excalidrawAPI]);

  // Helper to paint the grid directly to the DOM for max performance
  const paintCustomGrid = (appState: any, config: GridSettingsConfig) => {
    if (!gridOverlayRef.current) return;
    
    const zoom = appState.zoom?.value || 1;
    const scrollX = appState.scrollX || 0;
    const scrollY = appState.scrollY || 0;

    if (config.layout === 'blank' || config.layout === 'grid' || !config.enabled) {
      gridOverlayRef.current.style.backgroundImage = 'none';
      return;
    }

    gridOverlayRef.current.style.backgroundPosition = `${scrollX * zoom}px ${scrollY * zoom}px`;
    
    const scaledSize = config.size * zoom;
    const color = 'rgba(255, 255, 255, 0.08)'; // Subtle grid for dark mode
    
    let paths = '';
    let svgWidth = scaledSize;
    let svgHeight = scaledSize;

    if (config.layout === 'horizontal') {
      paths = `<path d="M 0 ${scaledSize} L ${scaledSize} ${scaledSize}" fill="none" stroke="${color}" stroke-width="${config.strokeWidth || 1}"/>`;
    } else if (config.layout === 'vertical') {
      paths = `<path d="M ${scaledSize} 0 L ${scaledSize} ${scaledSize}" fill="none" stroke="${color}" stroke-width="${config.strokeWidth || 1}"/>`;
    }

    const encodedSVG = encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${svgWidth}" height="${svgHeight}">${paths}</svg>`);
    gridOverlayRef.current.style.backgroundImage = `url("data:image/svg+xml;utf8,${encodedSVG}")`;
    gridOverlayRef.current.style.backgroundSize = `${svgWidth}px ${svgHeight}px`;
  };

  // Handle custom background change from our injected UI
  const handleBgChange = useCallback((color: string) => {
    setCurrentBg(color);
    if (excalidrawAPI) {
      excalidrawAPI.updateScene({
        appState: {
          viewBackgroundColor: "transparent"
        }
      });
    }
  }, [excalidrawAPI]);

  // Whoever reads it sees the whole page first, whatever screen it was drawn on.
  useEffect(() => {
    if (!isReadOnly || !excalidrawAPI) return;
    const frame = requestAnimationFrame(() => excalidrawAPI.scrollToContent(undefined, { fitToContent: true, animate: false }));
    return () => cancelAnimationFrame(frame);
  }, [isReadOnly, excalidrawAPI]);

  // Right-click drag panning for desktop mouse users
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !excalidrawAPI) return;

    // Registered only past the guard so the early return cannot leak it (U16).
    const trackMouse = (e: MouseEvent) => {
      lastMousePos.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener('mousemove', trackMouse);

    let isDragging = false;
    let startX = 0;
    let startY = 0;
    let initialScrollX = 0;
    let initialScrollY = 0;
    let hasMoved = false;

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button === 2) {
        isDragging = true;
        hasMoved = false;
        startX = e.clientX;
        startY = e.clientY;
        const appState = excalidrawAPI.getAppState();
        initialScrollX = appState.scrollX || 0;
        initialScrollY = appState.scrollY || 0;
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!isDragging) return;

      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (Math.hypot(dx, dy) > 2) {
        hasMoved = true;
      }

      if (hasMoved) {
        document.body.style.cursor = 'grabbing';
        container.style.cursor = 'grabbing';

        const appState = excalidrawAPI.getAppState();
        const zoom = appState.zoom?.value || 1;

        const newScrollX = initialScrollX + dx / zoom;
        const newScrollY = initialScrollY + dy / zoom;

        excalidrawAPI.updateScene({
          appState: {
            scrollX: newScrollX,
            scrollY: newScrollY,
          },
        });

        setOverlayTransform((prev) => ({
          ...prev,
          scrollX: newScrollX,
          scrollY: newScrollY,
          zoom,
        }));

        if (gridOverlayRef.current) {
          paintCustomGrid({ ...appState, scrollX: newScrollX, scrollY: newScrollY }, gridConfigRef.current);
        }
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (e.button === 2) {
        if (isDragging && hasMoved) {
          document.body.style.cursor = '';
          container.style.cursor = '';
        }
        isDragging = false;
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (hasMoved) {
        e.preventDefault();
        e.stopPropagation();
        hasMoved = false;
      }
    };

    /**
     * Validate a file before inserting it into the canvas.
     * Returns true if ok, shows an alert and returns false if too big.
     */
    const validateFileSize = (file: File): boolean => {
      if (file.size > MAX_IMAGE_FILE_BYTES) {
        const maxMB = (MAX_IMAGE_FILE_BYTES / 1024 / 1024).toFixed(0);
        const fileMB = (file.size / 1024 / 1024).toFixed(1);
        alert(
          `"${file.name}" is ${fileMB} MB — images must be under ${maxMB} MB each.\n\n` +
          `Tip: compress it first (TinyPNG, Squoosh, etc.) and re-upload.`
        );
        return false;
      }
      return true;
    };

    const handleMediaUpload = (file: File, clientX: number, clientY: number) => {
      // ── Validate size at upload time ─────────────────────────────────────────
      if (!validateFileSize(file)) return;

      const reader = new FileReader();
      reader.onload = async (event) => {
        const dataUrl = event.target?.result as string;
        if (!dataUrl) return;
        
        const mime = file.type.toLowerCase();
        const picture = mime.startsWith('audio/') || mime.startsWith('video/') ? null : await pictureFrame(dataUrl);

        const appState = excalidrawAPI.getAppState();
        const zoom = appState.zoom?.value || 1;
        
        const container = containerRef.current;
        let rect = { left: 0, top: 0 };
        if (container) rect = container.getBoundingClientRect();
        
        let { width, height } = picture ?? { width: 400, height: 300 };

        if (mime.startsWith('audio/')) {
          width = 320;
          height = 60;
        } else if (mime.startsWith('video/')) {
          width = 480;
          height = 270;
        }
        
        // Excalidraw coordinate math
        const x = (clientX - rect.left) / zoom - (appState.scrollX || 0) - (width / 2);
        const y = (clientY - rect.top) / zoom - (appState.scrollY || 0) - (height / 2);
        
        const id = Math.random().toString(36).substring(2, 9);
        // Never an embeddable with the media as its link: Excalidraw blanks such links when the note is opened again.
        const fileId = crypto.randomUUID();
        const newFile = { id: fileId, mimeType: file.type || dataUrl.slice(5, dataUrl.indexOf(';')), dataURL: dataUrl, created: Date.now() };
        const newElement = {
          type: 'image',
          fileId,
          status: 'saved',
          scale: [1, 1],
          crop: null,
          id: id,
          x: x,
          y: y,
          width: width,
          height: height,
          link: null,
          assetMimeType: newFile.mimeType,
          version: 1,
          versionNonce: Math.floor(Math.random() * 1000000),
          isDeleted: false,
          groupIds: [],
          boundElements: null,
          updated: Date.now(),
          backgroundColor: "transparent",
          strokeColor: "transparent",
          fillStyle: "hachure",
          strokeWidth: 1,
          strokeStyle: "solid",
          roughness: 1,
          opacity: 100,
        };
        
        excalidrawAPI.addFiles([newFile]);
        const updatedElements = [...excalidrawAPI.getSceneElements(), newElement];
        excalidrawAPI.updateScene({
          elements: updatedElements,
        });

        setOverlayElements(updatedElements);
        setOverlayFiles((known) => ({ ...known, [fileId]: newFile }));
      };
      reader.readAsDataURL(file);
    };

    const isMediaFile = (file: File) => {
      const mime = file.type.toLowerCase();
      return (
        mime.startsWith('image/') ||
        mime.startsWith('video/') ||
        mime.startsWith('audio/') ||
        file.name.endsWith('.gif') ||
        file.name.endsWith('.apng') ||
        file.name.endsWith('.svg') ||
        file.name.endsWith('.webp') ||
        file.name.endsWith('.mp4') ||
        file.name.endsWith('.webm') ||
        file.name.endsWith('.mp3')
      );
    };

    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file && isMediaFile(file)) {
            e.preventDefault();
            e.stopPropagation();
            handleMediaUpload(file, lastMousePos.current.x, lastMousePos.current.y);
            return;
          }
        }
      }
    };

    const handleDrop = (e: DragEvent) => {
      const files = e.dataTransfer?.files;
      if (!files) return;
      for (const file of Array.from(files)) {
        if (isMediaFile(file)) {
          e.preventDefault();
          e.stopPropagation();
          handleMediaUpload(file, e.clientX, e.clientY);
          return;
        }
      }
    };

    container.addEventListener('pointerdown', handlePointerDown, { capture: true });
    window.addEventListener('pointermove', handlePointerMove, { capture: true });
    window.addEventListener('pointerup', handlePointerUp, { capture: true });
    container.addEventListener('contextmenu', handleContextMenu, { capture: true });
    if (!isReadOnly) {
      container.addEventListener('paste', handlePaste as any, { capture: true });
      container.addEventListener('drop', handleDrop as any, { capture: true });
    }

    return () => {
      window.removeEventListener('mousemove', trackMouse);
      container.removeEventListener('pointerdown', handlePointerDown, { capture: true });
      window.removeEventListener('pointermove', handlePointerMove, { capture: true });
      window.removeEventListener('pointerup', handlePointerUp, { capture: true });
      container.removeEventListener('contextmenu', handleContextMenu, { capture: true });
      container.removeEventListener('paste', handlePaste as any, { capture: true });
      container.removeEventListener('drop', handleDrop as any, { capture: true });
    };
  }, [excalidrawAPI, isReadOnly]);

  useEffect(() => {
    if (!incoming || !excalidrawAPI) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const apply = () => {
      const app = excalidrawAPI.getAppState();
      // Not under somebody's pen.
      if (app.editingTextElement || app.newElement || app.multiElement || app.selectedElementsAreBeingDragged || app.isResizing || app.isRotating) {
        timer = setTimeout(apply, 400);
        return;
      }
      excalidrawAPI.addFiles(Object.values(incoming.files));
      const elements = restoreElements(incoming.merge(excalidrawAPI.getSceneElements()) as any, null);
      incoming.done(elements);
      excalidrawAPI.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER });
    };
    apply();
    return () => clearTimeout(timer);
  }, [incoming, excalidrawAPI]);

  // Fired when the user draws on the canvas or changes state inside Excalidraw
  const handleChange = useCallback((elements: any, appState: any, files: any) => {
    paintCustomGrid(appState, gridConfigRef.current);
    
    // ── Detect newly uploaded images via Excalidraw native handler ─────────────
    // Excalidraw adds images to the `files` map on upload. We diff against our
    // known set to find new ones and immediately validate their size.
    if (files && excalidrawAPI) {
      const fileEntries = Object.entries(files) as [string, any][];
      const oversizedIds: string[] = [];

      for (const [fileId, fileData] of fileEntries) {
        if (knownFileIdsRef.current.has(fileId)) continue; // already seen
        knownFileIdsRef.current.add(fileId);

        // dataURL length (base64) is ~4/3 of the raw byte size
        const approxBytes = fileData?.dataURL
          ? Math.round((fileData.dataURL.length * 3) / 4)
          : 0;

        if (approxBytes > MAX_IMAGE_FILE_BYTES) {
          oversizedIds.push(fileId);
        }
      }

      if (oversizedIds.length > 0) {
        const maxMB = (MAX_IMAGE_FILE_BYTES / 1024 / 1024).toFixed(0);

        // Remove the elements that reference the oversized files
        const cleanedElements = (elements as any[]).filter(
          (el) => !(el.fileId && oversizedIds.includes(el.fileId))
        );

        // Update scene without the bad elements
        excalidrawAPI.updateScene({ elements: cleanedElements });

        // Alert the user immediately
        alert(
          `${oversizedIds.length > 1 ? `${oversizedIds.length} images were` : 'An image was'} rejected because ` +
          `${oversizedIds.length > 1 ? 'they exceed' : 'it exceeds'} the ${maxMB} MB limit per image.\n\n` +
          `Tip: compress images at squoosh.app or tinypng.com before uploading.`
        );

        // Remove them from known set so we don't re-process
        oversizedIds.forEach(id => knownFileIdsRef.current.delete(id));

        // Don't propagate the change with oversized files
        return;
      }
    }

    const { collaborators: _collaborators, ...restAppState } = appState;

    setOverlayElements(elements);
    if (files) setOverlayFiles(files);
    setOverlayTransform({
      scrollX: appState.scrollX || 0,
      scrollY: appState.scrollY || 0,
      zoom: appState.zoom?.value || 1,
      selectedElementIds: appState.selectedElementIds || {},
    });
    
    onSceneChange({
      elements,
      appState: {
        ...restAppState,
        viewBackgroundColor: currentBg,
      },
      files,
    });
  }, [onSceneChange, currentBg, excalidrawAPI]);

  const UIOptions = useMemo(() => ({
    canvasActions: {
      changeViewBackgroundColor: false,
      clearCanvas: true,
      loadScene: false,
      saveToActiveFile: false,
      toggleTheme: false,
      saveAsImage: true,
    },
  }), []);

  const hamburgerProps = useMemo(() => ({
    config: gridConfig,
    onChange: handleGridConfigChange,
    viewBackgroundColor: currentBg,
    onBgChange: handleBgChange,
  }), [gridConfig, handleGridConfigChange, currentBg, handleBgChange]);

  return (
    <div ref={containerRef} className={styles.container} style={{ backgroundColor: currentBg }}>
      <div 
        ref={gridOverlayRef}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          pointerEvents: 'none',
        }}
      />
      <MediaOverlay
        elements={overlayElements}
        files={overlayFiles}
        scrollX={overlayTransform.scrollX}
        scrollY={overlayTransform.scrollY}
        zoom={overlayTransform.zoom}
        selectedElementIds={overlayTransform.selectedElementIds}
        isReadOnly={isReadOnly}
      />
      {!isLayoutReady ? (
        <div
          className={styles.loadingScene}
          style={{
            flex: 1,
            width: '100%',
            height: '100%',
            backgroundColor: currentBg,
          }}
          aria-hidden="true"
        />
      ) : (
        <ExcalidrawWrapper
          excalidrawAPI={setExcalidrawAPI}
          initialData={initialData}
          onChange={handleChange}
          viewModeEnabled={isReadOnly}
          theme="dark"
          UIOptions={UIOptions}
          hamburgerProps={hamburgerProps}
        />
      )}
    </div>
  );
}
