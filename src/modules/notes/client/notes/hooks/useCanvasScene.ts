import { useCallback, useEffect, useRef, useState } from 'react';
import { canvasAdapter, CANVAS_SCHEMA_VERSION } from '../adapters/canvas.adapter';
import { canvasRepository } from '../repositories/canvas.repository';
import type { CanvasSceneData, CanvasState } from '../models/canvas.models';

export function useCanvasScene(noteId: string | null, userId?: string | null) {
  useEffect(() => {
    const activeId = userId || 'local-user';
    canvasRepository.setActiveUserId(activeId);
  }, [userId]);
  const [initialScene, setInitialScene] = useState<CanvasSceneData | null>(null);
  const [loading, setLoading] = useState(true);
  const [canvasState, setCanvasState] = useState<CanvasState>({
    status: 'idle',
    lastSavedAt: null,
    isDirty: false,
    errorMessage: null,
  });

  const sceneRef = useRef<CanvasSceneData | null>(null);
  const lastSavedFingerprintRef = useRef<string>('');
  const isDirtyRef = useRef(false);
  const triggerRef = useRef(0);
  // Track the noteId that sceneRef currently belongs to, for cleanup saves
  const activeNoteIdRef = useRef<string | null>(null);
  // When loading fails we must not let an empty editor overwrite the stored scene.
  const loadFailedRef = useRef(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const retryLoad = useCallback(() => setLoadAttempt((n) => n + 1), []);

  // Flush the crash buffer when the page is hidden or closed (the throttle may be pending).
  useEffect(() => {
    const flush = () => {
      const id = activeNoteIdRef.current;
      if (id && isDirtyRef.current && sceneRef.current) {
        canvasRepository.saveImmediate(id, sceneRef.current, CANVAS_SCHEMA_VERSION, true);
      }
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, []);

  // Used to notify useCanvasPersistence without re-rendering the whole tree
  const [saveTrigger, setSaveTrigger] = useState(0);

  useEffect(() => {
    if (!noteId) {
      setInitialScene(null);
      lastSavedFingerprintRef.current = '';
      setLoading(false);
      return;
    }

    // ─── Emergency flush before loading a new note ───────────────────────────
    // If we're switching away from a dirty note, stage its scene in the IndexedDB crash
    // buffer right away before we reset state for the incoming note.
    const previousNoteId = activeNoteIdRef.current;
    if (previousNoteId && previousNoteId !== noteId && isDirtyRef.current && sceneRef.current) {
      canvasRepository.saveImmediate(previousNoteId, sceneRef.current, CANVAS_SCHEMA_VERSION, true);
    }

    activeNoteIdRef.current = noteId;
    loadFailedRef.current = false;

    let isMounted = true;
    setLoading(true);
    setCanvasState(s => ({ ...s, status: 'loading' }));

    canvasRepository.load(noteId).then((doc) => {
      if (!isMounted) return;
      
      let data: CanvasSceneData;
      if (doc) {
        const migrated = canvasAdapter.migrateScene(doc, doc.schemaVersion, CANVAS_SCHEMA_VERSION);
        data = canvasAdapter.deserialize(migrated.scene) || canvasAdapter.createEmptyScene();
        setCanvasState(s => ({ ...s, lastSavedAt: migrated.savedAt, status: 'saved' }));
      } else {
        data = canvasAdapter.createEmptyScene();
        setCanvasState(s => ({ ...s, status: 'idle', lastSavedAt: null }));
      }

      sceneRef.current = data;
      lastSavedFingerprintRef.current = canvasAdapter.getSceneFingerprint(data);
      isDirtyRef.current = false;
      setInitialScene(data);
      setLoading(false);
    }).catch((err: unknown) => {
      if (!isMounted) return;
      console.error('[useCanvasScene] Failed to load canvas', err);
      loadFailedRef.current = true;
      sceneRef.current = null;
      isDirtyRef.current = false;
      setInitialScene(null);
      setLoading(false);
      setCanvasState((s) => ({
        ...s,
        status: 'error',
        isDirty: false,
        errorMessage: 'This canvas could not be loaded. Your saved copy is untouched. Try again.',
      }));
    });

    return () => {
      isMounted = false;
    };
  }, [noteId, loadAttempt]);

  const handleSceneChange = useCallback((scene: CanvasSceneData) => {
    if (loadFailedRef.current) return;
    sceneRef.current = scene;

    // Ignore no-op Excalidraw mount/hover/resize/cursor callbacks where no durable content changed
    const nextFingerprint = canvasAdapter.getSceneFingerprint(scene);
    if (nextFingerprint === lastSavedFingerprintRef.current) {
      return;
    }
    lastSavedFingerprintRef.current = nextFingerprint;

    triggerRef.current += 1;

    // ─── SAFETY NET: throttled IndexedDB crash buffer ─────────────────────────
    // Even if the debounced save below never fires (tab closed or crashed), the
    // latest scene is recovered from the editor buffer on the next load.
    if (noteId) {
      canvasRepository.saveImmediate(noteId, scene, CANVAS_SCHEMA_VERSION);
    }

    // We update the state once so UI can reflect "saving..." or "unsaved changes"
    if (!isDirtyRef.current) {
      isDirtyRef.current = true;
      setCanvasState((s) => ({ ...s, isDirty: true, status: 'saving' }));
    }
    
    // The persistence hook commits the scene and outbox together after this debounce.
    setSaveTrigger(triggerRef.current);
  }, [noteId]);

  return {
    initialScene,
    setInitialScene,
    loading,
    loadFailed: canvasState.status === 'error' && initialScene === null && !loading,
    retryLoad,
    canvasState,
    setCanvasState,
    handleSceneChange,
    sceneRef,
    isDirtyRef,
    saveTrigger,
  };
}
