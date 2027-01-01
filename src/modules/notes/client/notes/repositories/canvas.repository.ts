import type { CanvasDocument, CanvasSceneData } from '../models/canvas.models';
import { LocalWorkspace } from '@/src/modules/notes/client/personal-workspace/local/facade';
import { computeSha256 } from '@/src/modules/notes/shared/personal-workspace/serialization';
import type { AssetRecord } from '@/src/modules/notes/shared/personal-workspace/contracts';
import type { PersonalWorkspaceRepository } from '@/src/modules/notes/client/personal-workspace/local/repository';
import { capturesIn, type El } from '@/src/modules/notes/shared/capture/arrange';
import { notesRepository } from './notes.repository';
import { dataUrl, restorePastedMedia } from './canvasMedia';

/** Max size for a single image file added to the canvas (checked at upload time). */
export const MAX_IMAGE_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per media file

/** Max size for the whole serialized scene stored in localStorage. */
const MAX_SCENE_BYTES = 10 * 1024 * 1024; // 10 MB total

/** What other people changed, worked out from the elements as they are at that moment. */
export type PagePatch = (shown: readonly unknown[]) => { puts: readonly unknown[]; dels: readonly string[]; background?: string; files?: Record<string, unknown> };

export type SaveResult =
  | { ok: true; trimmed: false }
  | { ok: true; trimmed: true; droppedFileIds: string[]; reason: string }
  | { ok: false; error: string };

type StoredDrawing = {
  doc?: { objects?: Record<string, Record<string, unknown>>; assets?: Record<string, Record<string, unknown>> };
  elements?: Array<Record<string, unknown>>;
  assetHashes?: Record<string, string>;
  files?: Record<string, unknown>;
};

/** The pictures of a stored drawing, by the file id its images use. The bytes lie under that id, or under their hash. */
export async function storedPictures(repository: PersonalWorkspaceRepository, drawing: StoredDrawing): Promise<Map<string, AssetRecord>> {
  const found = new Map<string, AssetRecord>();
  const resolveAsset = async (fileId: string) => {
    if (found.has(fileId)) return;
    const docAsset = drawing.doc?.assets?.[fileId];
    const hash =
      drawing.assetHashes?.[fileId] ??
      (typeof docAsset?.hash === 'string' ? docAsset.hash : undefined) ??
      (drawing.files?.[fileId] as { assetHash?: string } | undefined)?.assetHash;
    const asset = (await repository.getAsset(fileId)) ?? (hash ? await repository.getAsset(hash) : null);
    if (asset) found.set(fileId, asset);
  };

  for (const { fileId, isDeleted } of drawing.elements ?? []) {
    if (typeof fileId !== 'string' || isDeleted) continue;
    await resolveAsset(fileId);
  }
  for (const obj of Object.values(drawing.doc?.objects ?? {})) {
    if (obj?.type === 'media' && typeof obj.assetId === 'string' && obj.assetId) {
      await resolveAsset(obj.assetId);
    }
  }
  return found;
}

/** Minimum interval between crash-buffer writes for one note. */
const EDITOR_BUFFER_THROTTLE_MS = 1000;

export class CanvasRepository {
  private activeUserId: string | null = null;
  private pendingBuffers = new Map<string, { userId: string; scene: CanvasSceneData }>();
  private bufferTimers = new Map<string, ReturnType<typeof setTimeout>>();

  /** The captures the open editor of a note has been shown. */
  private shownCaptures = new Map<string, Set<string>>();
  private openEditors = new Map<string, () => Promise<void>>();
  private openPages = new Map<string, (patch: PagePatch) => Promise<void>>();

  /** An open page says how to take in what other people changed, without losing what is being done on it. */
  registerPage(noteId: string, take: (patch: PagePatch) => Promise<void>): () => void {
    this.openPages.set(noteId, take);
    return () => { if (this.openPages.get(noteId) === take) this.openPages.delete(noteId); };
  }
  openPage(noteId: string) {
    return this.openPages.get(noteId);
  }

  showCaptures(noteId: string, elements: readonly unknown[]): void {
    this.shownCaptures.set(noteId, new Set(capturesIn([...elements] as El[]).map(({ id }) => id)));
  }

  capturesShown(noteId: string): ReadonlySet<string> {
    return this.shownCaptures.get(noteId) ?? new Set();
  }

  /** An open editor says how to save it at once, for work that rewrites the stored drawing. */
  registerEditor(noteId: string, save: () => Promise<void>): () => void {
    this.openEditors.set(noteId, save);
    return () => {
      if (this.openEditors.get(noteId) === save) this.openEditors.delete(noteId);
    };
  }

  async saveOpenEditors(): Promise<void> {
    await Promise.all([...this.openEditors.values()].map((save) => save()));
  }

  setActiveUserId(userId: string | null): void {
    this.activeUserId = userId;
  }

  private getKey(noteId: string) {
    return `sidequesthq.canvas.${noteId}`;
  }

  /** Emergency backup key — written synchronously on every scene change, never throws. */
  private getBackupKey(noteId: string) {
    return `sidequesthq.canvas.backup.${noteId}`;
  }

  private resolveNoteMetadata(userId: string, noteId: string): { title?: string; notebookId?: string } {
    try {
      const workspaceState = LocalWorkspace.getLocalWorkspace(userId).getNotesState();
      const wsNote = workspaceState.notes.find((n) => n.id === noteId);
      if (wsNote) {
        return { title: wsNote.title, notebookId: wsNote.notebookId };
      }
      const cachedState = notesRepository.getInitialState(userId);
      const cachedNote = cachedState.notes.find((n) => n.id === noteId);
      if (cachedNote) {
        return { title: cachedNote.title, notebookId: cachedNote.notebookId };
      }
    } catch {}
    return {};
  }

  getLegacyStorageInventory(): Array<{
    noteId: string;
    hasPrimary: boolean;
    hasBackup: boolean;
    primaryHash: string | null;
    backupHash: string | null;
    differs: boolean;
  }> {
    if (typeof window === 'undefined') return [];
    const noteIds = new Set<string>();
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith('sidequesthq.canvas.backup.')) noteIds.add(key.slice('sidequesthq.canvas.backup.'.length));
      else if (key?.startsWith('sidequesthq.canvas.')) noteIds.add(key.slice('sidequesthq.canvas.'.length));
    }
    return Array.from(noteIds, (noteId) => {
      const readHash = (key: string) => {
        const raw = window.localStorage.getItem(key);
        if (!raw) return null;
        try {
          return computeSha256(JSON.stringify(JSON.parse(raw)));
        } catch {
          return 'invalid';
        }
      };
      const primaryHash = readHash(this.getKey(noteId));
      const backupHash = readHash(this.getBackupKey(noteId));
      return {
        noteId,
        hasPrimary: primaryHash !== null,
        hasBackup: backupHash !== null,
        primaryHash,
        backupHash,
        differs: primaryHash !== null && backupHash !== null && primaryHash !== backupHash,
      };
    });
  }

  private getEffectiveUserId(): string {
    return this.activeUserId || 'local-user';
  }

  async load(noteId: string): Promise<CanvasDocument | null> {
    if (typeof window === 'undefined') return null;

    const userId = this.getEffectiveUserId();

    // 1. First priority: Load from account-scoped LocalWorkspace (IndexedDB)
    if (userId) {
      try {
        const workspace = LocalWorkspace.getLocalWorkspace(userId);
        await this.rescueAnonymousDrawing(userId, noteId);
        const note = await workspace.getRepository().getNote(noteId);
        if (note && note.contentType === 'canvas') {
          const rawCanvasData = (note as any).canvasData;
          if (rawCanvasData) {
            const repository = workspace.getRepository();
            const files: Record<string, unknown> = { ...(rawCanvasData.files || {}) };
            const pictures = await storedPictures(repository, rawCanvasData);
            for (const [fileId, asset] of pictures) {
              files[fileId] = { id: fileId, mimeType: asset.mimeType, dataURL: dataUrl(asset), created: Date.parse(note.createdAt) || 0 };
            }

            let rehydratedDoc = rawCanvasData.doc as { assets?: Record<string, Record<string, unknown>> } | undefined;
            if (rehydratedDoc && typeof rehydratedDoc === 'object' && rehydratedDoc.assets) {
              const nextAssets: Record<string, Record<string, unknown>> = { ...rehydratedDoc.assets };
              for (const [assetId, asset] of pictures) {
                if (nextAssets[assetId]) {
                  nextAssets[assetId] = { ...nextAssets[assetId], dataUrl: dataUrl(asset), hash: asset.hash };
                }
              }
              rehydratedDoc = { ...rehydratedDoc, assets: nextAssets };
            }

            let rehydratedScene: CanvasSceneData = {
              ...(rehydratedDoc && { doc: rehydratedDoc }),
              elements: rawCanvasData.elements || [],
              appState: rawCanvasData.appState || {},
              files,
            };

            // Crash recovery: an editor buffer newer than the committed note holds edits made
            // after the last commit (tab closed or crashed inside the save debounce).
            const buffer = await workspace.getRepository().getPersistedEditorBuffer(noteId).catch(() => null);
            const buffered = buffer?.bufferPayload as Partial<CanvasSceneData> | undefined;
            if (
              buffer?.isDirty && Array.isArray(buffered?.elements) &&
              (!note.updatedAt || buffer.lastKeystrokeAt > note.updatedAt)
            ) {
              rehydratedScene = {
                ...(buffered.doc ? { doc: buffered.doc } : rehydratedDoc ? { doc: rehydratedDoc } : {}),
                elements: buffered.elements,
                appState: buffered.appState || rehydratedScene.appState,
                files: { ...files, ...(buffered.files || {}) },
              };
            }

            rehydratedScene = await restorePastedMedia(rehydratedScene, (hash) => repository.getAsset(hash));

            return {
              noteId,
              scene: JSON.stringify(rehydratedScene),
              schemaVersion: rawCanvasData.schemaVersion || 1,
              savedAt: note.updatedAt,
            };
          }
        }
      } catch (err) {
        console.warn('[canvas] IndexedDB retrieval error, falling back to localStorage:', err);
      }
    }

    // 2. Fall back to primary legacy localStorage key
    const saved = window.localStorage.getItem(this.getKey(noteId));
    if (saved) {
      try {
        const doc = JSON.parse(saved);
        if (userId) {
          this.migrateLegacyDocToIndexedDB(userId, doc).catch(() => {});
        }
        return doc;
      } catch (e) {
        console.error('Failed to parse CanvasDocument (primary)', e);
      }
    }

    // 3. Fall back to emergency backup key
    const backup = window.localStorage.getItem(this.getBackupKey(noteId));
    if (backup) {
      try {
        console.warn('[canvas] Loaded from emergency backup for note', noteId);
        const doc = JSON.parse(backup);
        if (userId) {
          this.migrateLegacyDocToIndexedDB(userId, doc).catch(() => {});
        }
        return doc;
      } catch (e) {
        console.error('Failed to parse CanvasDocument (backup)', e);
      }
    }

    return null;
  }

  /**
   * Phones used to save a signed-in user's drawings into the anonymous workspace. When the user's own
   * copy is still blank, copy that drawing over, once. The anonymous copy is kept.
   */
  private async rescueAnonymousDrawing(userId: string, noteId: string): Promise<void> {
    if (userId === 'local-user') return;
    const doneKey = `undone.drawing-rescued.${noteId}`;
    try {
      if (window.localStorage.getItem(doneKey)) return;
      const workspace = LocalWorkspace.getLocalWorkspace(userId);
      const own = await workspace.getRepository().getNote(noteId);
      if (own?.contentType !== 'canvas' || own.canvasData?.elements?.length) return;

      const stray = await LocalWorkspace.getLocalWorkspace('local-user').getRepository().getNote(noteId);
      if (stray?.contentType !== 'canvas' || !stray.canvasData?.elements?.length) return;
      const anonymous = new CanvasRepository();
      anonymous.setActiveUserId('local-user');
      const doc = await anonymous.load(noteId);
      if (!doc) return;
      const receipt = await workspace.saveCanvasScene(noteId, JSON.parse(doc.scene), {
        title: own.title,
        notebookId: own.notebookId,
      });
      if (receipt.ok) window.localStorage.setItem(doneKey, '1');
    } catch (error) {
      console.warn('[canvas] Could not recover an earlier phone drawing:', error);
    }
  }

  /**
   * Transparently migrates a legacy localStorage CanvasDocument into IndexedDB LocalWorkspace
   * only when note metadata is known, avoiding orphan "Untitled Note" / "default-notebook" writes.
   */
  private async migrateLegacyDocToIndexedDB(userId: string, doc: CanvasDocument): Promise<void> {
    try {
      const workspace = LocalWorkspace.getLocalWorkspace(userId);
      const existing = await workspace.getRepository().getNote(doc.noteId);
      if (!existing) {
        const meta = this.resolveNoteMetadata(userId, doc.noteId);
        if (!meta.title && !meta.notebookId) {
          // Wait for notesRepository migration to import the note with its real notebook & title
          return;
        }
        let sceneObj: any;
        try {
          sceneObj = JSON.parse(doc.scene);
        } catch {
          sceneObj = { elements: [], appState: {}, files: {} };
        }
        const receipt = await workspace.saveCanvasScene(doc.noteId, sceneObj, meta);
        if (receipt.ok) this.clearBackup(doc.noteId);
      } else {
        this.clearBackup(doc.noteId);
      }
    } catch (e) {
      console.warn('[canvas] Legacy migration notice:', e);
    }
  }

  /**
   * Save a canvas document.
   * Directs to LocalWorkspace IndexedDB (up to 500 MB capacity, ZERO image stripping!).
   * Also maintains a safe, synchronous localStorage emergency backup without image bloat.
   */
  async save(doc: CanvasDocument): Promise<SaveResult> {
    if (typeof window === 'undefined') {
      return { ok: false, error: 'Canvas cannot be persisted during server rendering' };
    }

    const userId = this.getEffectiveUserId();

    if (userId) {
      try {
        let sceneObj: any;
        try {
          sceneObj = JSON.parse(doc.scene);
        } catch {
          sceneObj = { elements: [], appState: {}, files: {} };
        }

        const workspace = LocalWorkspace.getLocalWorkspace(userId);
        const meta = this.resolveNoteMetadata(userId, doc.noteId);
        const receipt = await workspace.saveCanvasScene(doc.noteId, sceneObj, { ...meta, knownCaptures: this.shownCaptures.get(doc.noteId) });

        if (receipt.ok) {
          this.showCaptures(doc.noteId, sceneObj.elements ?? []);
          // The commit also cleared the IndexedDB editor buffer; drop retired localStorage copies.
          this.clearBackup(doc.noteId);
          return { ok: true, trimmed: false };
        }
        return { ok: false, error: receipt.error || 'Canvas could not be committed to local storage' };
      } catch (idbErr) {
        return {
          ok: false,
          error: idbErr instanceof Error ? idbErr.message : 'IndexedDB save failed',
        };
      }
    }

    // Fallback if no user is authenticated: save to localStorage
    const fullData = JSON.stringify(doc);

    if (fullData.length <= MAX_SCENE_BYTES) {
      try {
        window.localStorage.setItem(this.getKey(doc.noteId), fullData);
        window.localStorage.setItem(this.getBackupKey(doc.noteId), fullData);
        return { ok: true, trimmed: false };
      } catch (e) {
        const error = e instanceof Error ? e.message : 'localStorage write failed';
        console.error('[canvas] save failed:', e);
        return { ok: false, error };
      }
    }

    return { ok: false, error: 'Canvas exceeds the local storage limit and was not saved' };
  }

  /** Writes a drawing into another note, used when a note is duplicated or a deleted one comes back. */
  async copyTo(doc: CanvasDocument, noteId: string, meta: { title: string; notebookId: string }): Promise<void> {
    const receipt = await LocalWorkspace.getLocalWorkspace(this.getEffectiveUserId()).saveCanvasScene(
      noteId,
      JSON.parse(doc.scene),
      meta,
    );
    if (!receipt.ok) throw new Error(receipt.error || 'The drawing could not be copied');
  }

  /**
   * Synchronous emergency backup — writes immediately to a separate localStorage key
   * and updates live in-memory editor buffer in LocalWorkspace.
   * NEVER throws.
   */
  saveImmediate(noteId: string, scene: CanvasSceneData, _schemaVersion?: number, flush = false): void {
    if (typeof window === 'undefined') return;
    // The IndexedDB editor buffer is the crash buffer (U9). Writes are throttled so large
    // scenes with images are not cloned and stored on every pointer move.
    this.pendingBuffers.set(noteId, { userId: this.getEffectiveUserId(), scene });
    if (flush) {
      this.writeBuffer(noteId);
      return;
    }
    if (!this.bufferTimers.has(noteId)) {
      this.bufferTimers.set(noteId, setTimeout(() => this.writeBuffer(noteId), EDITOR_BUFFER_THROTTLE_MS));
    }
  }

  private writeBuffer(noteId: string): void {
    const timer = this.bufferTimers.get(noteId);
    if (timer) clearTimeout(timer);
    this.bufferTimers.delete(noteId);
    const pending = this.pendingBuffers.get(noteId);
    this.pendingBuffers.delete(noteId);
    if (!pending) return;
    try {
      LocalWorkspace.getLocalWorkspace(pending.userId).updateCanvasEditorBuffer(noteId, pending.scene);
    } catch (error) {
      console.warn('[canvas] Could not stage the editor buffer:', error);
    }
  }

  /** Removes the retired localStorage scene copies for a note once IndexedDB has it. */
  clearBackup(noteId: string): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(this.getBackupKey(noteId));
      window.localStorage.removeItem(this.getKey(noteId));
    } catch {
      // ignore
    }
  }
}

export const canvasRepository = new CanvasRepository();
