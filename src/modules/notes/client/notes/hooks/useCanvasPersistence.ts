import { useCallback, useEffect, useRef } from 'react';
import { canvasRepository } from '../repositories/canvas.repository';
import { canvasAdapter, CANVAS_SCHEMA_VERSION } from '../adapters/canvas.adapter';
import type { CanvasSceneData, CanvasState } from '../models/canvas.models';

export function useCanvasPersistence(
  noteId: string | null,
  sceneRef: React.MutableRefObject<CanvasSceneData | null>,
  isDirtyRef: React.MutableRefObject<boolean>,
  setCanvasState: React.Dispatch<React.SetStateAction<CanvasState>>,
  saveTrigger: number,
  onSaveComplete?: () => void,
) {
  const saveTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previousNoteId = useRef(noteId);
  const latest = useRef({ noteId, saveTrigger, onSaveComplete });

  useEffect(() => {
    latest.current = { noteId, saveTrigger, onSaveComplete };
  }, [noteId, saveTrigger, onSaveComplete]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirtyRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirtyRef]);

  const persist = useCallback(async (
    targetNoteId: string,
    scene: CanvasSceneData,
    trigger: number,
    updateUi: boolean,
  ) => {
    const snapshot = structuredClone(scene);
    const serialized = canvasAdapter.serialize(snapshot);
    const now = new Date().toISOString();
    const result = await canvasRepository.save({
      noteId: targetNoteId,
      scene: serialized,
      schemaVersion: CANVAS_SCHEMA_VERSION,
      savedAt: now,
    });

    const stillCurrent =
      latest.current.noteId === targetNoteId && latest.current.saveTrigger === trigger;
    // IndexedDB plus its outbox is the only write path (U12): no legacy MongoDB mirror.
    if (result.ok) {
      if (updateUi && stillCurrent) {
        isDirtyRef.current = false;
        setCanvasState((state) => ({
          ...state,
          isDirty: false,
          status: 'saved',
          lastSavedAt: now,
          errorMessage: result.trimmed ? result.reason : null,
        }));
        latest.current.onSaveComplete?.();
      }
    } else if (updateUi && stillCurrent) {
      setCanvasState((state) => ({
        ...state,
        status: 'error',
        errorMessage: result.error,
      }));
    }
  }, [isDirtyRef, setCanvasState]);

  useEffect(() => {
    if (!noteId) return;
    return canvasRepository.registerEditor(noteId, async () => {
      const scene = sceneRef.current;
      if (scene && isDirtyRef.current) await persist(noteId, scene, latest.current.saveTrigger, true);
    });
  }, [noteId, sceneRef, isDirtyRef, persist]);

  useEffect(() => {
    const switchedNote = previousNoteId.current !== noteId;
    previousNoteId.current = noteId;
    if (!noteId || !isDirtyRef.current || switchedNote) return;

    if (saveTimeout.current) clearTimeout(saveTimeout.current);
    const scheduledTrigger = saveTrigger;
    saveTimeout.current = setTimeout(() => {
      const scene = sceneRef.current;
      if (scene) void persist(noteId, scene, scheduledTrigger, true);
    }, 1500);

    return () => {
      if (saveTimeout.current) clearTimeout(saveTimeout.current);
      saveTimeout.current = null;
    };
  }, [noteId, saveTrigger, sceneRef, isDirtyRef, persist]);

  useEffect(() => () => {
    if (saveTimeout.current) clearTimeout(saveTimeout.current);
    const scene = sceneRef.current;
    if (noteId && isDirtyRef.current && scene) {
      // Flush on note switch/unmount. Failures must be visible, never an unhandled rejection (U11).
      persist(noteId, scene, latest.current.saveTrigger, false).catch((error) => {
        console.error('[canvas] Saving the previous note failed:', error);
        setCanvasState((state) => ({
          ...state,
          status: 'error',
          errorMessage: 'The previous canvas could not be saved. Reopen it to retry.',
        }));
      });
    }
  }, [noteId, sceneRef, isDirtyRef, persist, setCanvasState]);
}
