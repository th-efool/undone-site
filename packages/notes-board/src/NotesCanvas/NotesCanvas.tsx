'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createStore, zOnTop } from '@undone/canvas/core';
import { createCollabSession, type CollabSession, type CollabTransport, type PeerPresence } from '@undone/canvas/collab';
import { CanvasView, type CanvasHandle } from '@undone/canvas/react';
import { MAX_IMAGE_FILE_BYTES, type CanvasSceneData, type CanvasState } from '../types';
import { applyIncomingScene, canvasDocToScene, patchOps, sceneToCanvasDoc, toCompatElements, type ScenePatch } from './sceneBridge';
import { UNDONE_BLOCK_REGISTRY, undoneBlockRenderer } from './undoneBlocks';
import { NotesTiles, type PageLink } from '../NotesTiles/NotesTiles';
import { hasTiles, isTilePage } from '../NotesTiles/elements';
import styles from './NotesCanvas.module.css';

interface NotesCanvasProps {
  noteId: string;
  initialScene: CanvasSceneData | null;
  onSceneChange: (scene: CanvasSceneData) => void;
  isReadOnly?: boolean;
  /** Lessons write to this note, and they draw. A blank one opens in the drawing editor. */
  forLessons?: boolean;
  /** What the app gives the page: its name, its tasks, the other notes. */
  page?: PageLink;
  canvasStatus?: CanvasState;
  collab?: {
    transport: CollabTransport;
    peerId: string;
    name: string;
    color?: string;
  };
  /** A change made outside this editor. `merge` turns what is on screen into what should be. */
  incoming?: {
    merge: (shown: readonly unknown[]) => unknown[];
    files: Record<string, unknown>;
    done: (applied: readonly unknown[]) => void;
  } | null;
  /** What other people changed, one thing at a time. Asked for once nothing is held, and answered with the page after it. */
  changes?: { patch: (shown: readonly unknown[]) => ScenePatch; done: (scene: CanvasSceneData) => void } | null;
}

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export const NotesCanvas: React.FC<NotesCanvasProps> = function NotesCanvas({
  noteId,
  initialScene,
  onSceneChange,
  isReadOnly = false,
  forLessons = false,
  page,
  collab,
  incoming,
  changes,
}) {
  const canvasRef = useRef<CanvasHandle>(null);
  const onSceneChangeRef = useRef(onSceneChange);
  onSceneChangeRef.current = onSceneChange;
  const sessionRef = useRef<CollabSession | null>(null);
  const [peers, setPeers] = useState<PeerPresence[]>([]);

  const store = useMemo(() => {
    return createStore(sceneToCanvasDoc(initialScene));
    // Re-create store only when switching noteId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteId]);

  /** Notes made of tiles, and new ones, open as tiles. Older drawings stay drawings. */
  const [tiles, setTiles] = useState(() => isTilePage(store.getDoc(), !forLessons));

  useEffect(() => {
    return store.subscribe(({ doc, origin }) => {
      if (origin === 'local' || origin === 'history') {
        onSceneChangeRef.current(canvasDocToScene(doc));
      }
    });
  }, [store]);

  const held = useRef(false);
  useEffect(() => {
    const set = (event: PointerEvent) => { held.current = event.type === 'pointerdown'; };
    const types = ['pointerdown', 'pointerup', 'pointercancel'] as const;
    types.forEach((type) => window.addEventListener(type, set, true));
    return () => types.forEach((type) => window.removeEventListener(type, set, true));
  }, []);

  useEffect(() => {
    if (!incoming) return;
    const merged = incoming.merge(toCompatElements(store.getDoc()));
    applyIncomingScene(store, merged, incoming.files);
    if (merged.length) setTiles(hasTiles(merged) && isTilePage(store.getDoc(), false));
    incoming.done(merged);
  }, [incoming, store]);

  useEffect(() => {
    if (!changes) return;
    const run = () => {
      const ops = patchOps(store.getDoc(), changes.patch(toCompatElements(store.getDoc())));
      if (ops.length) store.apply(ops, { origin: 'remote' });
      if (hasTiles(toCompatElements(store.getDoc()))) setTiles(isTilePage(store.getDoc(), false));
      changes.done(canvasDocToScene(store.getDoc()));
    };
    if (!held.current) return run();
    // Nothing moves under somebody's hand.
    const later = () => { setTimeout(() => { if (!off) run(); }); };
    let off = false;
    window.addEventListener('pointerup', later, { once: true });
    window.addEventListener('pointercancel', later, { once: true });
    return () => {
      off = true;
      window.removeEventListener('pointerup', later);
      window.removeEventListener('pointercancel', later);
    };
  }, [changes, store]);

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

  useEffect(() => {
    if (!collab) {
      sessionRef.current = null;
      setPeers([]);
      return;
    }

    const session = createCollabSession(store, collab.transport, {
      peerId: collab.peerId,
      name: collab.name,
      color: collab.color || '#38bdf8',
    });
    sessionRef.current = session;
    const unsubPresence = session.subscribePresence(setPeers);
    session.requestSync();

    const ctrl = canvasRef.current?.getController();
    let lastSelectionKey = ctrl ? [...ctrl.getState().selection].join(',') : '';
    const unsubCtrl = ctrl?.subscribe((viewState) => {
      const nextKey = [...viewState.selection].join(',');
      if (nextKey !== lastSelectionKey) {
        lastSelectionKey = nextKey;
        session.updatePresence({ selection: [...viewState.selection] });
      }
    });

    const pruneTimer = setInterval(() => {
      session.prunePresence();
    }, 5_000);

    return () => {
      clearInterval(pruneTimer);
      unsubPresence();
      unsubCtrl?.();
      session.destroy();
      sessionRef.current = null;
      setPeers([]);
    };
  }, [collab, store]);

  const handleContainerPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const session = sessionRef.current;
    const cam = canvasRef.current?.getCamera();
    if (!session || !cam) return;
    const rect = e.currentTarget.getBoundingClientRect();
    session.updatePresence({
      cursor: {
        x: (e.clientX - rect.left - cam.x) / cam.zoom,
        y: (e.clientY - rect.top - cam.y) / cam.zoom,
      },
    });
  }, []);

  if (tiles) {
    return (
      <div className={styles.container} data-notes-canvas="tiles">
        <NotesTiles store={store} noteId={noteId} isReadOnly={isReadOnly} page={page} />
      </div>
    );
  }

  return (
    <div
      className={styles.container}
      data-notes-canvas="undone-v2"
      onPointerMove={handleContainerPointerMove}
    >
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
        peers={peers}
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
