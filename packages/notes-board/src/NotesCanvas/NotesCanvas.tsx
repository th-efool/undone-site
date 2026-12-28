'use client';

import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { createStore, zOnTop } from '@undone/canvas/core';
import { CanvasView, type CanvasHandle } from '@undone/canvas/react';
import { MAX_IMAGE_FILE_BYTES, type CanvasSceneData, type CanvasState } from '../types';
import { applyIncomingScene, canvasDocToScene, sceneToCanvasDoc, toCompatElements } from './sceneBridge';
import { UNDONE_BLOCK_REGISTRY, undoneBlockRenderer } from './undoneBlocks';
import styles from './NotesCanvas.module.css';

interface NotesCanvasProps {
  noteId: string;
  initialScene: CanvasSceneData | null;
  onSceneChange: (scene: CanvasSceneData) => void;
  isReadOnly?: boolean;
  canvasStatus?: CanvasState;
  /** A change made outside this editor. `merge` turns what is on screen into what should be. */
  incoming?: {
    merge: (shown: readonly unknown[]) => unknown[];
    files: Record<string, unknown>;
    done: (applied: readonly unknown[]) => void;
  } | null;
}

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export function NotesCanvas({
  noteId,
  initialScene,
  onSceneChange,
  isReadOnly = false,
  incoming,
}: NotesCanvasProps) {
  const canvasRef = useRef<CanvasHandle>(null);
  const onSceneChangeRef = useRef(onSceneChange);
  onSceneChangeRef.current = onSceneChange;

  const store = useMemo(() => {
    return createStore(sceneToCanvasDoc(initialScene));
    // Re-create store only when switching noteId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteId]);

  useEffect(() => {
    return store.subscribe(({ doc, origin }) => {
      if (origin === 'local' || origin === 'history') {
        onSceneChangeRef.current(canvasDocToScene(doc));
      }
    });
  }, [store]);

  useEffect(() => {
    if (!incoming) return;
    const merged = incoming.merge(toCompatElements(store.getDoc()));
    applyIncomingScene(store, merged, incoming.files);
    incoming.done(merged);
  }, [incoming, store]);

  const handleAssetUpload = useCallback(async (file: File) => {
    if (file.size > MAX_IMAGE_FILE_BYTES) {
      const maxMB = (MAX_IMAGE_FILE_BYTES / 1024 / 1024).toFixed(0);
      const fileMB = (file.size / 1024 / 1024).toFixed(1);
      throw new Error(
        `"${file.name}" is ${fileMB} MB — files must be under ${maxMB} MB each.`,
      );
    }
    const dataUrl = await readDataUrl(file);
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `asset_${Math.random().toString(36).slice(2, 10)}`;
    const mime = file.type || 'application/octet-stream';
    let width = 360;
    let height = 240;
    if (mime.startsWith('audio/')) {
      width = 320;
      height = 56;
    } else if (mime.startsWith('video/')) {
      width = 480;
      height = 270;
    } else if (mime.startsWith('image/') && typeof Image !== 'undefined') {
      try {
        const img = new Image();
        img.src = dataUrl;
        await img.decode();
        if (img.naturalWidth && img.naturalHeight) {
          const scale = Math.min(400 / img.naturalWidth, 300 / img.naturalHeight, 1);
          width = Math.round(img.naturalWidth * scale);
          height = Math.round(img.naturalHeight * scale);
        }
      } catch {
        // Keep default dimensions if browser cannot decode
      }
    }
    return {
      asset: { id, mime, dataUrl },
      width,
      height,
    };
  }, []);

  const insertBlock = useCallback(
    (
      blockType:
        | 'note-card'
        | 'undone:markdown'
        | 'undone:flashcard'
        | 'undone:mini-kanban'
        | 'undone:backlink',
    ) => {
      const cam = canvasRef.current?.getCamera() ?? { x: 0, y: 0, zoom: 1 };
      const x = Math.round((-cam.x + 240) / cam.zoom);
      const y = Math.round((-cam.y + 160) / cam.zoom);
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `blk_${Math.random().toString(36).slice(2, 10)}`;
      store.apply([
        UNDONE_BLOCK_REGISTRY.createPutOp(blockType, {
          id,
          x,
          y,
          z: zOnTop(store.getDoc()),
        }),
      ]);
      const ctrl = canvasRef.current?.getController();
      if (ctrl) {
        ctrl.setSelection([id]);
        ctrl.setEditing(id);
      }
    },
    [store],
  );

  return (
    <div className={styles.container} data-notes-canvas="undone-v2">
      {!isReadOnly && (
        <div className={styles.blockBar} onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            className={styles.blockBtn}
            onClick={() => insertBlock('note-card')}
          >
            + Note Card
          </button>
          <button
            type="button"
            className={styles.blockBtn}
            onClick={() => insertBlock('undone:markdown')}
          >
            + Markdown
          </button>
          <button
            type="button"
            className={styles.blockBtn}
            onClick={() => insertBlock('undone:flashcard')}
          >
            + Flashcard
          </button>
          <button
            type="button"
            className={styles.blockBtn}
            onClick={() => insertBlock('undone:mini-kanban')}
          >
            + Tasks
          </button>
          <button
            type="button"
            className={styles.blockBtn}
            onClick={() => insertBlock('undone:backlink')}
          >
            + Link
          </button>
        </div>
      )}
      <CanvasView
        store={store}
        canvasRef={canvasRef}
        readOnly={isReadOnly}
        fitOnMount={isReadOnly}
        renderBlock={undoneBlockRenderer}
        onAssetUpload={handleAssetUpload}
        onError={(msg) => {
          if (typeof window !== 'undefined' && typeof window.alert === 'function') {
            window.alert(msg);
          }
        }}
      />
    </div>
  );
}
