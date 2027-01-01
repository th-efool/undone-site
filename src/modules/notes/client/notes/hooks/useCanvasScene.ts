import { useCallback, useEffect, useRef, useState } from 'react';
import { canvasAdapter, CANVAS_SCHEMA_VERSION } from '../adapters/canvas.adapter';
import { canvasRepository, type PagePatch } from '../repositories/canvas.repository';
import type { CanvasSceneData, CanvasState } from '../models/canvas.models';
import { LocalWorkspace } from '../../personal-workspace/local/facade';
import { mergeCaptures, type El } from '../../../shared/capture/arrange';
import { DEFAULT_SETTINGS } from '../../../shared/capture/contracts';

/** A drawing that changed outside its open editor. `merge` gets what is on screen at that moment. */
export interface IncomingScene {
  merge: (shown: readonly unknown[]) => unknown[];
  files: Record<string, unknown>;
  done: (applied: readonly unknown[]) => void;
}

const versions = (elements: readonly unknown[]) =>
  JSON.stringify((elements as El[]).filter((el) => !el.isDeleted).map((el) => [el.id, el.version]));

export interface PageChanges { patch: PagePatch; done: (scene: CanvasSceneData) => void }

export function useCanvasScene(noteId: string | null, userId?: string | null) {
  useEffect(() => {
    const activeId = userId || 'local-user';
    canvasRepository.setActiveUserId(activeId);
  }, [userId]);
  const [incoming, setIncoming] = useState<IncomingScene | null>(null);
  const [changes, setChanges] = useState<PageChanges | null>(null);
  /** What the editor will report back once the incoming drawing is in; that is no edit of the person's. */
  const appliedRef = useRef<string | null>(null);
  const [initialScene, setInitialScene] = useState<CanvasSceneData | null>(null);
  const [fetching, setFetching] = useState(true);
  /** The note that `initialScene` belongs to. Another one is not in yet, even before its load has begun. */
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const loading = fetching || loadedId !== noteId;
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
      setLoadedId(null);
      lastSavedFingerprintRef.current = '';
      setFetching(false);
      return;
    }

    // ─── Emergency flush before loading a new note ───────────────────────────
    // If we're switching away from a dirty note, stage its scene in the IndexedDB crash
    // buffer right away before we reset state for the incoming note.
    const previousNoteId = activeNoteIdRef.current;
    if (previousNoteId && previousNoteId !== noteId && isDirtyRef.current && sceneRef.current) {
      canvasRepository.saveImmediate(previousNoteId, sceneRef.current, CANVAS_SCHEMA_VERSION, true);
    }
    if (previousNoteId !== noteId) {
      // That work is the previous note's; closing the page now must not put it in this one.
      sceneRef.current = null;
      isDirtyRef.current = false;
    }

    activeNoteIdRef.current = noteId;
    loadFailedRef.current = false;

    let isMounted = true;
    setFetching(true);
    setIncoming(null);
    setChanges(null);
    appliedRef.current = null;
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
      canvasRepository.showCaptures(noteId, data.elements);
      setInitialScene(data);
      setLoadedId(noteId);
      setFetching(false);
    }).catch((err: unknown) => {
      if (!isMounted) return;
      console.error('[useCanvasScene] Failed to load canvas', err);
      loadFailedRef.current = true;
      sceneRef.current = null;
      isDirtyRef.current = false;
      setInitialScene(null);
      setLoadedId(noteId);
      setFetching(false);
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
    if (appliedRef.current !== null) {
      const own = appliedRef.current !== versions(scene.elements);
      appliedRef.current = null;
      if (!own) {
        lastSavedFingerprintRef.current = nextFingerprint;
        return;
      }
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

  // Something was kept from a lesson, or tidied, while this drawing is open: show it here too.
  useEffect(() => {
    if (!noteId || loading) return;
    let active = true;
    let seen: string | null = null;
    const workspace = LocalWorkspace.getLocalWorkspace(userId || 'local-user');
    const stop = workspace.onExternalChange(() => {
      void (async () => {
        const stored = await workspace.getRepository().getNote(noteId);
        if (!stored || stored.contentType !== 'canvas' || stored.updatedAt === seen) return;
        seen = stored.updatedAt;
        const doc = await canvasRepository.load(noteId);
        const scene = doc && canvasAdapter.deserialize(doc.scene);
        if (!active || !scene) return;
        const elements = scene.elements as El[];
        if (!isDirtyRef.current && versions(elements) === versions(sceneRef.current?.elements ?? [])) return;
        setIncoming({
          files: scene.files as Record<string, unknown>,
          merge: (shown) => isDirtyRef.current
            ? mergeCaptures([...shown] as El[], elements, canvasRepository.capturesShown(noteId), stored.capture?.settings ?? DEFAULT_SETTINGS)
            : elements,
          done: (applied) => {
            canvasRepository.showCaptures(noteId, elements);
            if (!isDirtyRef.current) appliedRef.current = versions(applied);
          },
        });
      })().catch((error) => console.warn('[canvas] Could not take over a change from outside:', error));
    });
    return () => {
      active = false;
      stop();
    };
  }, [noteId, loading, userId]);

  // Other people's changes, one batch after another.
  useEffect(() => {
    if (!noteId || loading || loadFailedRef.current) return;
    let open = true;
    let turn: Promise<void> = Promise.resolve();
    const leave = new Set<() => void>();
    const stop = canvasRepository.registerPage(noteId, (patch) => {
      turn = turn.catch(() => undefined).then(() => new Promise<void>((resolve, reject) => {
        if (!open) return reject(new Error('The page was closed.'));
        const gone = () => reject(new Error('The page was closed.'));
        leave.add(gone);
        setChanges({ patch, done: (scene) => { leave.delete(gone); handleSceneChange(scene); resolve(); } });
      }));
      return turn;
    });
    return () => {
      open = false;
      stop();
      leave.forEach((gone) => gone());
    };
  }, [noteId, loading, handleSceneChange]);

  return {
    incoming,
    changes,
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
