/**
 * Production LocalWorkspace Facade
 *
 * Implements Section 4.2 of `plans/undone-local-first-github-sync.md`:
 * - High-level local-first workspace interface
 * - Single entry point for notebooks, canvas notes, binary image assets, and outbox mutations
 * - Guarantees atomic local commits before emitting "Saved on this device"
 * - Maintains crash-safe live editor buffers for uncommitted keystrokes/drawings
 * - Manages subscriptions and synchronizes domain NotesStateEntity for dashboard UI
 */

import type {
  WorkspaceScope,
  NotebookRecord,
  NoteRecord,
  CanvasNoteRecord,
  KanbanNoteRecord,
  CanvasNoteData,
  AssetRecord,
  ScheduleTaskRecord,
  OutboxMutation,
  LocalReceipt,
  SyncSummary,
  SyncStatus,
  LocalStateExportBundle,
} from '@/src/modules/notes/shared/personal-workspace/contracts';
import {
  workspaceScopeSchema,
  scheduleTaskRecordSchema,
} from '@/src/modules/notes/shared/personal-workspace/contracts';
import {
  computeSha256,
  normalizeNotebookRecord,
  normalizeNoteRecord,
  validateAssetRecord,
  validateNotebookRecord,
  validateNoteRecord,
} from '@/src/modules/notes/shared/personal-workspace/serialization';
import { createAssetRecord, parseDataUrl } from '@/src/modules/notes/shared/personal-workspace/media';
import type {
  NotesStateEntity,
  NotebookEntity,
  NoteDocument,
  NotesSort,
  NotesFilter,
} from '@/src/modules/notes/client/notes/models/notes.models';
import { capturesIn, mergeCaptures, type El } from '@/src/modules/notes/shared/capture/arrange';
import { DEFAULT_SETTINGS, type NoteCapture } from '@/src/modules/notes/shared/capture/contracts';
import { toBoard } from '@/src/modules/notes/client/notes/adapters/kanban.adapter';
import {
  PersonalWorkspaceRepository,
  sanitizeCanvasAppStateForStorage,
  type PersonalWorkspaceRepoOptions,
  type MutationType,
  type EntityType,
  type ImportBundleResult,
  type RecoverableRecordConflict,
} from './repository';

// ============================================================================
// Workspace Snapshot & Command Contracts
// ============================================================================

export interface WorkspaceSnapshot {
  scope: WorkspaceScope;
  notebooks: NotebookRecord[];
  notes: NoteRecord[];
  assets: AssetRecord[];
  pendingOutbox: OutboxMutation[];
  generation: number;
  notesState: NotesStateEntity;
}

export type WorkspaceCommand =
  | {
      type: 'save_notebook';
      notebook: NotebookRecord;
      mutationType?: 'create' | 'update';
    }
  | {
      type: 'save_canvas_note';
      note: CanvasNoteRecord;
      assets?: AssetRecord[];
      mutationType?: 'create' | 'update';
    }
  | {
      type: 'save_kanban_note';
      note: KanbanNoteRecord;
      mutationType?: 'create' | 'update';
    }
  | {
      type: 'save_note';
      note: NoteRecord;
      assets?: AssetRecord[];
      mutationType?: 'create' | 'update';
    }
  | {
      type: 'save_canvas_scene';
      noteId: string;
      scene: {
        elements: unknown[];
        appState: unknown;
        files?: Record<string, unknown>;
      };
      title?: string;
      notebookId?: string;
    }
  | {
      type: 'delete_entity';
      entityType: 'notebook' | 'note' | 'asset' | 'schedule';
      entityId: string;
    }
  | {
      type: 'save_asset';
      asset: AssetRecord;
    }
  | {
      type: 'save_schedule_task';
      task: ScheduleTaskRecord;
      mutationType?: 'create' | 'update';
    }
  | {
      type: 'delete_schedule_task';
      taskId: string;
    };

export interface SceneMeta {
  title?: string;
  notebookId?: string;
  order?: number;
  archived?: boolean;
  capture?: NoteCapture;
  /** The captures the editor has been shown, so that ones kept elsewhere meanwhile are told from ones deleted here. */
  knownCaptures?: ReadonlySet<string>;
}

export interface LocalWorkspaceOptions extends PersonalWorkspaceRepoOptions {
  initialSort?: NotesSort;
  initialFilter?: NotesFilter;
}

// ============================================================================
// Asset Extraction Utility
// ============================================================================

/**
 * Extracts and cryptographically validates AssetRecords from Excalidraw-compatible
 * scene files (data URLs, raw base64, or existing asset records).
 */
export function extractAssetsFromSceneFiles(files?: Record<string, unknown>): AssetRecord[] {
  if (!files || typeof files !== 'object') return [];
  const assets: AssetRecord[] = [];

  for (const [key, file] of Object.entries(files)) {
    if (!file || typeof file !== 'object') continue;
    const fileObj = file as Record<string, unknown>;

    const fileId = (typeof fileObj.id === 'string' ? fileObj.id : undefined) || key;
    let base64Data = '';
    let mimeType = (typeof fileObj.mimeType === 'string' ? fileObj.mimeType : undefined) || 'image/png';

    if (typeof fileObj.base64Data === 'string') {
      base64Data = fileObj.base64Data;
    } else if (typeof fileObj.dataURL === 'string') {
      const match = fileObj.dataURL.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        mimeType = match[1];
        base64Data = match[2];
      } else {
        base64Data = fileObj.dataURL;
      }
    }

    if (!base64Data) continue;

    let byteLength = typeof fileObj.byteLength === 'number' ? fileObj.byteLength : 0;
    let decodedBytes: Buffer | Uint8Array;

    if (typeof Buffer !== 'undefined') {
      decodedBytes = Buffer.from(base64Data, 'base64');
      byteLength = decodedBytes.byteLength;
    } else {
      const binStr = atob(base64Data);
      byteLength = binStr.length;
      decodedBytes = new Uint8Array(byteLength);
      for (let i = 0; i < byteLength; i++) {
        decodedBytes[i] = binStr.charCodeAt(i);
      }
    }

    const computedHash = computeSha256(decodedBytes);

    const assetRecord: AssetRecord = {
      id: fileId,
      hash: typeof fileObj.hash === 'string' && fileObj.hash.length === 64 ? fileObj.hash : computedHash,
      mimeType,
      byteLength,
      base64Data,
    };

    // If caller provided a hash that diverged, prefer computed cryptographic hash
    if (fileObj.hash && fileObj.hash !== computedHash) {
      console.warn(
        `[LocalWorkspace] Provided asset hash ${fileObj.hash} did not match computed ${computedHash}. Using computed SHA-256.`
      );
      assetRecord.hash = computedHash;
    }

    validateAssetRecord(assetRecord, { isChunked: true });
    assets.push(assetRecord);
  }

  return assets;
}

// ============================================================================
// Production LocalWorkspace Facade
// ============================================================================

export class LocalWorkspace {
  readonly userId: string;
  private repo: PersonalWorkspaceRepository;
  private scope: WorkspaceScope | null = null;
  private listeners = new Set<() => void>();
  private isSaving = false;
  private lastError: Error | null = null;
  private lastSyncedAt: string | null = null;
  private activeNotebookId: string | null = null;
  private activeNoteId: string | null = null;
  private notebookSort: NotesSort = 'manual';
  private noteSort: NotesSort = 'manual';
  private filter: NotesFilter = 'all';
  private generation = 0;
  private isOpen = false;
  private cachedNotesState: NotesStateEntity;
  private unsubscribeSaveSuccess: (() => void) | null = null;
  private unsubscribeSaveError: (() => void) | null = null;
  private unsubscribeRemoteSnapshot: (() => void) | null = null;

  private static instances = new Map<string, LocalWorkspace>();

  constructor(userId: string, options: LocalWorkspaceOptions = {}) {
    if (!userId || userId.trim() === '') {
      throw new Error('User ID is required for account-scoped LocalWorkspace');
    }
    this.userId = userId.trim();
    this.repo = new PersonalWorkspaceRepository(this.userId, options);
    if (options.initialSort) {
      this.notebookSort = options.initialSort;
      this.noteSort = options.initialSort;
    }
    if (options.initialFilter) {
      this.filter = options.initialFilter;
    }

    this.cachedNotesState = {
      notebooks: [],
      notes: [],
      selectedNotebookId: null,
      selectedNoteId: null,
      notebookSort: this.notebookSort,
      noteSort: this.noteSort,
      filter: this.filter,
    };
  }

  /**
   * Singleton / instance factory per user ID
   */
  public static getLocalWorkspace(userId: string, options?: LocalWorkspaceOptions): LocalWorkspace {
    if (!userId || userId.trim() === '') {
      throw new Error('User ID is required for getLocalWorkspace');
    }
    const cleanId = userId.trim();
    let instance = LocalWorkspace.instances.get(cleanId);
    if (!instance) {
      instance = new LocalWorkspace(cleanId, options);
      LocalWorkspace.instances.set(cleanId, instance);
    }
    return instance;
  }

  /**
   * Resets all cached workspace instances (used for isolation testing)
   */
  public static resetAllInstances(): void {
    LocalWorkspace.instances.clear();
  }

  getRepository(): PersonalWorkspaceRepository {
    return this.repo;
  }

  isReady(): boolean {
    return this.isOpen;
  }

  getGeneration(): number {
    return this.generation;
  }

  /**
   * Opens the local workspace under the given scope.
   * Loads notebooks, notes, assets, and pending outbox mutations from IndexedDB.
   */
  async open(scope: WorkspaceScope): Promise<WorkspaceSnapshot> {
    const parsedScope = workspaceScopeSchema.parse(scope);
    if (parsedScope.userId !== this.userId) {
      throw new Error(
        `Scope userId "${parsedScope.userId}" does not match workspace userId "${this.userId}"`
      );
    }
    this.scope = parsedScope;
    await this.repo.initialize();

    // Hook repository save events to notify subscribers
    if (!this.unsubscribeSaveSuccess) {
      this.unsubscribeSaveSuccess = this.repo.onSaveSuccess(() => this.refreshAndNotify());
    }
    if (!this.unsubscribeRemoteSnapshot) {
      this.unsubscribeRemoteSnapshot = this.repo.onRemoteSnapshotApplied(() => this.refreshAndNotify());
    }
    if (!this.unsubscribeSaveError) {
      this.unsubscribeSaveError = this.repo.onSaveError((errEvent) => {
        this.lastError = errEvent.error;
        this.notifySubscribers();
      });
    }

    // Subscribe to cross-tab broadcast notifications
    const lockCoordinator = this.repo.getLockCoordinator();
    const channel = lockCoordinator.getChannel();
    if (channel) {
      channel.onmessage = (event) => {
        if (event.data?.type !== 'WORKSPACE_MUTATED' || event.data.tabId === lockCoordinator.tabId) return;
        // Another tab committed: re-read IndexedDB first, otherwise this tab keeps (and
        // later saves or publishes) its stale in-memory copy (S1).
        void this.repo.getDatabase().rehydrate()
          .then(() => this.refreshStateFromRepo())
          .then(() => {
            this.notifySubscribers();
            for (const listener of this.externalChangeListeners) listener();
          })
          .catch((err: unknown) => {
            this.lastError = err instanceof Error ? err : new Error(String(err));
            this.notifySubscribers();
          });
      };
    }

    await this.refreshStateFromRepo();

    const [notebooks, notes, assets, pendingOutbox] = await Promise.all([
      this.repo.getAllNotebooks<NotebookRecord>(),
      this.repo.getAllNotes<NoteRecord>(),
      this.repo.getAllAssets<AssetRecord>(),
      this.repo.getPendingOutbox() as Promise<OutboxMutation[]>,
    ]);

    this.isOpen = true;
    this.notifySubscribers();

    return {
      scope: this.scope,
      notebooks,
      notes,
      assets,
      pendingOutbox,
      generation: this.generation,
      notesState: this.getNotesState(),
    };
  }

  /**
   * Subscribes to local workspace state changes.
   * Returns an unsubscribe function.
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private externalChangeListeners = new Set<() => void>();

  /** Fires only after another tab changed the workspace and this tab re-read it. */
  onExternalChange(listener: () => void): () => void {
    this.externalChangeListeners.add(listener);
    return () => {
      this.externalChangeListeners.delete(listener);
    };
  }

  private noteDeletedListeners = new Set<(noteId: string) => void>();

  /** Fires when this tab deleted a note for good. */
  onNoteDeleted(listener: (noteId: string) => void): () => void {
    this.noteDeletedListeners.add(listener);
    return () => {
      this.noteDeletedListeners.delete(listener);
    };
  }

  private notifySubscribers(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (err) {
        console.error('[LocalWorkspace] subscriber listener threw:', err);
      }
    }
  }

  private refreshAndNotify(): void {
    void this.refreshStateFromRepo()
      .then(() => this.notifySubscribers())
      .catch((err: unknown) => {
        this.lastError = err instanceof Error ? err : new Error(String(err));
        this.notifySubscribers();
      });
  }

  /**
   * Returns the current domain-compatible NotesStateEntity.
   * Synchronous and always available for React renders.
   */
  getNotesState(): NotesStateEntity {
    return structuredClone(this.cachedNotesState);
  }

  /**
   * Applies a command to the workspace with optional generation checking.
   */
  async apply(command: WorkspaceCommand, expectedGeneration?: number): Promise<LocalReceipt> {
    if (expectedGeneration !== undefined && expectedGeneration !== this.generation) {
      return {
        ok: false,
        committedAt: null,
        outboxEntryId: null,
        error: `Generation mismatch: expected ${expectedGeneration}, current is ${this.generation}`,
      };
    }

    switch (command.type) {
      case 'save_notebook':
        return this.saveNotebook(command.notebook);

      case 'save_canvas_scene':
        return this.saveCanvasScene(command.noteId, command.scene, {
          title: command.title,
          notebookId: command.notebookId,
        });

      case 'save_canvas_note': {
        const normalizedNote = normalizeNoteRecord(command.note) as CanvasNoteRecord;
        const existing = await this.repo.getNote(normalizedNote.id);
        const mutType = command.mutationType || (existing ? 'update' : 'create');
        this.isSaving = true;
        this.notifySubscribers();
        try {
          const res = await this.repo.saveCanvasNoteAtomic(normalizedNote, command.assets || [], mutType);
          if (res.ok) {
            this.generation++;
            await this.refreshStateFromRepo();
            this.lastError = null;
          } else {
            this.lastError = new Error(res.error || 'Failed to save canvas note');
          }
          return res;
        } finally {
          this.isSaving = false;
          this.notifySubscribers();
        }
      }

      case 'save_kanban_note': {
        const normalizedNote = normalizeNoteRecord(command.note);
        const existing = await this.repo.getNote(normalizedNote.id);
        const mutType = command.mutationType || (existing ? 'update' : 'create');
        this.isSaving = true;
        this.notifySubscribers();
        try {
          const res = await this.repo.saveKanbanNoteAtomic(normalizedNote, mutType);
          if (res.ok) {
            this.generation++;
            await this.refreshStateFromRepo();
            this.lastError = null;
          } else {
            this.lastError = new Error(res.error || 'Failed to save kanban note');
          }
          return res;
        } finally {
          this.isSaving = false;
          this.notifySubscribers();
        }
      }

      case 'save_note': {
        if (command.note.contentType === 'canvas') {
          return this.apply({
            type: 'save_canvas_note',
            note: command.note,
            assets: command.assets,
            mutationType: command.mutationType,
          });
        }
        if (command.note.contentType === 'kanban') {
          return this.apply({
            type: 'save_kanban_note',
            note: command.note,
            mutationType: command.mutationType,
          });
        }
        // Markdown or other notes
        const normalizedNote = normalizeNoteRecord(command.note);
        const existing = await this.repo.getNote(normalizedNote.id);
        const mutType = command.mutationType || (existing ? 'update' : 'create');
        this.isSaving = true;
        this.notifySubscribers();
        try {
          const res = await this.repo.saveKanbanNoteAtomic(normalizedNote, mutType);
          if (res.ok) {
            this.generation++;
            await this.refreshStateFromRepo();
            this.lastError = null;
          } else {
            this.lastError = new Error(res.error || 'Failed to save note');
          }
          return res;
        } finally {
          this.isSaving = false;
          this.notifySubscribers();
        }
      }

      case 'delete_entity':
        return this.deleteEntity(command.entityType, command.entityId);

      case 'save_schedule_task':
        return this.saveScheduleTask(command.task);

      case 'delete_schedule_task':
        return this.deleteScheduleTask(command.taskId);

      case 'save_asset': {
        validateAssetRecord(command.asset);
        await this.repo.saveAsset(command.asset);
        return {
          ok: true,
          committedAt: new Date().toISOString(),
          outboxEntryId: null,
        };
      }

      default: {
        const exhaustiveCheck: never = command;
        throw new Error(`Unhandled workspace command: ${JSON.stringify(exhaustiveCheck)}`);
      }
    }
  }

  /**
   * Atomically saves or updates a notebook record and writes to outbox.
   */
  async saveNotebook(notebook: NotebookRecord): Promise<LocalReceipt> {
    const validated = normalizeNotebookRecord(notebook);
    const existing = await this.repo.getNotebook(validated.id);
    const mutationType: MutationType = existing ? 'update' : 'create';

    this.isSaving = true;
    this.notifySubscribers();
    try {
      const receipt = await this.repo.saveNotebookAtomic(validated, mutationType);
      if (receipt.ok) {
        this.generation++;
        await this.refreshStateFromRepo();
        this.lastError = null;
      } else {
        this.lastError = new Error(receipt.error || 'Failed to save notebook');
      }
      return receipt;
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      this.lastError = err instanceof Error ? err : new Error(errorMsg);
      return { ok: false, committedAt: null, outboxEntryId: null, error: errorMsg };
    } finally {
      this.isSaving = false;
      this.notifySubscribers();
    }
  }

  /**
   * Atomically saves an Excalidraw canvas scene, all extracted binary assets,
   * and corresponding outbox mutation records in one transaction.
   */
  async saveCanvasScene(
    noteId: string,
    scene: {
      doc?: Record<string, unknown>;
      elements: unknown[];
      appState: unknown;
      files?: Record<string, unknown>;
    },
    meta?: SceneMeta,
  ): Promise<LocalReceipt> {
    return this.exclusively(() => this.writeCanvasScene(noteId, scene, meta));
  }

  /** `saveCanvasScene` for callers that are inside `exclusively` already. */
  async writeCanvasScene(
    noteId: string,
    scene: { doc?: Record<string, unknown>; elements: unknown[]; appState: unknown; files?: Record<string, unknown> },
    meta?: SceneMeta,
  ): Promise<LocalReceipt> {
    if (!noteId || noteId.trim() === '') {
      throw new Error('noteId is required to save canvas scene');
    }

    const existingNote = await this.repo.getNote<NoteRecord>(noteId);
    let rawElements = Array.isArray(scene.elements)
      ? (scene.elements as Array<Record<string, unknown>>)
      : [];
    const storedElements = existingNote?.contentType === 'canvas' ? (existingNote.canvasData.elements as El[]) : [];
    // Kept or taken out somewhere else while this drawing was open.
    if (meta?.knownCaptures) {
      rawElements = mergeCaptures(rawElements as El[], storedElements, meta.knownCaptures, existingNote?.capture?.settings ?? DEFAULT_SETTINGS);
    }
    let capture = meta?.capture ?? existingNote?.capture;
    if (capture) {
      const here = new Set(capturesIn(rawElements as El[]).map(({ id }) => id));
      const removed = [...(capture.removed ?? []), ...capturesIn(storedElements).map(({ id }) => id)].filter((id) => !here.has(id));
      const { removed: _before, ...rest } = capture;
      capture = { ...rest, ...(removed.length && { removed: [...new Set(removed)].slice(-500) }) };
    }
    const deletedFileIds = new Set<string>();
    const activeFileIds = new Set<string>();
    for (const el of rawElements) {
      if (el && typeof el === 'object' && typeof el.fileId === 'string' && el.fileId) {
        if (el.isDeleted === true) {
          deletedFileIds.add(el.fileId);
        } else {
          activeFileIds.add(el.fileId);
        }
      }
    }

    const filteredFiles =
      scene.files && typeof scene.files === 'object'
        ? Object.fromEntries(
            Object.entries(scene.files).filter(
              ([fileId]) => !deletedFileIds.has(fileId) || activeFileIds.has(fileId)
            )
          )
        : scene.files;

    const assets = extractAssetsFromSceneFiles(filteredFiles);
    const assetHashes: Record<string, string> = {};
    const assetFileIds: string[] = [];

    for (const asset of assets) {
      assetHashes[asset.id] = asset.hash;
      assetFileIds.push(asset.id);
    }

    // Extract any inline dataUrl from v2 doc.assets and strip inline bytes before storing JSON
    let cleanedDoc: Record<string, unknown> | undefined;
    if (scene.doc && typeof scene.doc === 'object') {
      const rawDoc = scene.doc as { assets?: Record<string, Record<string, unknown>>; objects?: Record<string, Record<string, unknown>> };
      const rawDocAssets = rawDoc.assets && typeof rawDoc.assets === 'object' ? rawDoc.assets : {};
      const nextDocAssets: Record<string, Record<string, unknown>> = {};
      for (const [assetId, assetObj] of Object.entries(rawDocAssets)) {
        if (!assetObj || typeof assetObj !== 'object') continue;
        const inlineUrl = typeof assetObj.dataUrl === 'string' && assetObj.dataUrl.startsWith('data:') ? assetObj.dataUrl : null;
        let hash = typeof assetObj.hash === 'string' ? assetObj.hash : assetHashes[assetId];
        if (inlineUrl && !assetHashes[assetId]) {
          const parsed = parseDataUrl(inlineUrl);
          if (parsed) {
            const rec = createAssetRecord(inlineUrl, parsed.mimeType);
            assets.push({ ...rec, id: assetId });
            hash = rec.hash;
            assetHashes[assetId] = rec.hash;
            assetFileIds.push(assetId);
          }
        }
        const { dataUrl: _stripped, ...restAsset } = assetObj;
        nextDocAssets[assetId] = hash ? { ...restAsset, hash } : restAsset;
      }
      if (rawDoc.objects && typeof rawDoc.objects === 'object') {
        for (const obj of Object.values(rawDoc.objects)) {
          if (obj?.type === 'media' && typeof obj.assetId === 'string' && obj.assetId) {
            activeFileIds.add(obj.assetId);
          }
        }
      }
      cleanedDoc = { ...rawDoc, assets: nextDocAssets };
    }

    // An image whose bytes did not come along keeps pointing at the ones already stored.
    for (const fileId of activeFileIds) {
      const stored = assetHashes[fileId] ? null : await this.repo.getAsset<AssetRecord>(fileId);
      if (!stored) continue;
      assetHashes[fileId] = stored.hash;
      assetFileIds.push(fileId);
    }

    const mutationType: MutationType = existingNote ? 'update' : 'create';
    const now = new Date().toISOString();

    const canvasData: CanvasNoteData = {
      ...(cleanedDoc && { doc: cleanedDoc }),
      elements: rawElements,
      appState: sanitizeCanvasAppStateForStorage(scene.appState),
      assetFileIds,
      assetHashes,
      schemaVersion: cleanedDoc ? 2 : 1,
    };

    const targetNotebookId =
      meta?.notebookId ||
      existingNote?.notebookId ||
      this.activeNotebookId ||
      this.cachedNotesState.notebooks[0]?.id ||
      'default-notebook';

    const noteRecord = normalizeNoteRecord({
      id: noteId,
      notebookId: targetNotebookId,
      title: meta?.title || existingNote?.title || 'Untitled Note',
      order: meta?.order ?? existingNote?.order ?? 0,
      createdAt: existingNote?.createdAt || now,
      updatedAt: now,
      ownerId: existingNote?.ownerId ?? null,
      permission: existingNote?.permission || 'owner',
      tags: existingNote?.tags || [],
      favorite: existingNote?.favorite ?? false,
      shared: existingNote?.shared ?? false,
      archived: meta?.archived ?? existingNote?.archived ?? false,
      ...(existingNote?.away && { away: true }),
      ...(capture && { capture }),
      contentType: 'canvas',
      canvasData,
    }) as CanvasNoteRecord;

    this.isSaving = true;
    this.notifySubscribers();
    try {
      const receipt = await this.repo.saveCanvasNoteAtomic(noteRecord, assets, mutationType);
      if (receipt.ok) {
        this.generation++;
        await this.refreshStateFromRepo();
        this.lastError = null;
      } else {
        this.lastError = new Error(receipt.error || 'Failed to save canvas note');
      }
      return receipt;
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      this.lastError = err instanceof Error ? err : new Error(errorMsg);
      return { ok: false, committedAt: null, outboxEntryId: null, error: errorMsg };
    } finally {
      this.isSaving = false;
      this.notifySubscribers();
    }
  }

  /**
   * Updates the live in-memory editor buffer for typing/drawing without disk latency.
   * Discarded automatically once a committed save transaction succeeds.
   */
  updateCanvasEditorBuffer(noteId: string, scene: unknown): void {
    this.repo.updateEditorBuffer(noteId, scene, 'canvas', 1);
    this.notifySubscribers();
  }

  /**
   * Atomically deletes an entity and queues outbox deletion.
   * If deleting a notebook, also cascades deletion to its child notes.
   */
  async deleteEntity(
    entityType: 'notebook' | 'note' | 'asset' | 'schedule',
    entityId: string,
  ): Promise<LocalReceipt> {
    this.isSaving = true;
    this.notifySubscribers();
    try {
      if (entityType === 'notebook') {
        const allNotes = await this.repo.getAllNotes<NoteRecord>();
        const childNotes = allNotes.filter((n) => n.notebookId === entityId);
        for (const child of childNotes) {
          const removed = await this.repo.deleteEntityAtomic('note', child.id);
          if (removed.ok) this.noteDeletedListeners.forEach((listener) => listener(child.id));
        }
      }

      const receipt = await this.repo.deleteEntityAtomic(entityType as EntityType, entityId);
      if (receipt.ok) {
        if (entityType === 'note') this.noteDeletedListeners.forEach((listener) => listener(entityId));
        this.generation++;
        await this.refreshStateFromRepo();
        this.lastError = null;
      } else {
        this.lastError = new Error(receipt.error || 'Failed to delete entity');
      }
      return receipt;
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      this.lastError = err instanceof Error ? err : new Error(errorMsg);
      return { ok: false, committedAt: null, outboxEntryId: null, error: errorMsg };
    } finally {
      this.isSaving = false;
      this.notifySubscribers();
    }
  }

  /**
   * Atomically saves or updates a schedule / reminder task.
   */
  async saveScheduleTask(task: ScheduleTaskRecord): Promise<LocalReceipt> {
    const validated = scheduleTaskRecordSchema.parse(task);
    const existing = await this.repo.getScheduleTask(validated.id);
    const mutationType: MutationType = existing ? 'update' : 'create';

    this.isSaving = true;
    this.notifySubscribers();
    try {
      const receipt = await this.repo.saveScheduleTaskAtomic(validated, mutationType);
      if (receipt.ok) {
        this.generation++;
        await this.refreshStateFromRepo();
        this.lastError = null;
      } else {
        this.lastError = new Error(receipt.error || 'Failed to save schedule task');
      }
      return receipt;
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      this.lastError = err instanceof Error ? err : new Error(errorMsg);
      return { ok: false, committedAt: null, outboxEntryId: null, error: errorMsg };
    } finally {
      this.isSaving = false;
      this.notifySubscribers();
    }
  }

  /**
   * Atomically deletes a schedule / reminder task.
   */
  async deleteScheduleTask(taskId: string): Promise<LocalReceipt> {
    return this.deleteEntity('schedule', taskId);
  }

  /**
   * Retrieves all schedule / reminder tasks for this account.
   */
  async getScheduleTasks(): Promise<ScheduleTaskRecord[]> {
    return this.repo.getAllScheduleTasks();
  }

  /** Recovered sync conflicts awaiting a keep-local / keep-remote / keep-both choice (S10). */
  async listConflicts(): Promise<RecoverableRecordConflict[]> {
    return this.repo.listConflicts();
  }

  async resolveConflict(
    conflictId: string,
    choice: 'keep_local' | 'keep_remote' | 'keep_both',
  ): Promise<LocalReceipt> {
    const result = await this.repo.resolveConflict(conflictId, choice);
    if (result.ok) {
      this.generation++;
      await this.refreshStateFromRepo();
    }
    this.notifySubscribers();
    return result;
  }

  /**
   * Returns current sync summary indicating outbox depth and local/remote status.
   */
  async getSyncSummary(): Promise<SyncSummary> {
    const pending = await this.repo.getPendingOutbox();
    let conflictCount = 0;

    try {
      conflictCount = (await this.repo.listConflicts()).length;
    } catch {
      conflictCount = 0;
    }

    let status: SyncStatus = 'idle';
    if (this.isSaving) {
      status = 'saving_locally';
    } else if (this.lastError) {
      status = 'error';
    } else if (conflictCount > 0) {
      status = 'conflict';
    } else if (pending.length > 0) {
      status = 'queued';
    } else if (this.isOpen) {
      status = 'synced';
    }

    return {
      status,
      pendingMutations: pending.length,
      lastSyncedAt: this.lastSyncedAt,
      conflictCount,
      errorMessage: this.lastError?.message,
    };
  }

  /**
   * Exports an encrypted or raw recovery bundle as a Blob.
   * Conforms to local bundle schema with canonical SHA-256 checksum.
   */
  async exportRecoveryBundle(): Promise<Blob> {
    const bundle = (await this.repo.exportLocalStateBundle(true)) as unknown as LocalStateExportBundle;
    const json = JSON.stringify(bundle, null, 2);
    return new Blob([json], { type: 'application/json' });
  }

  /**
   * Imports a recovery bundle into this workspace.
   */
  async importRecoveryBundle(
    bundleOrBlob: LocalStateExportBundle | Blob
  ): Promise<ImportBundleResult> {
    let bundle: LocalStateExportBundle;
    if (bundleOrBlob instanceof Blob) {
      const text = await bundleOrBlob.text();
      bundle = JSON.parse(text) as LocalStateExportBundle;
    } else {
      bundle = bundleOrBlob;
    }

    const normalizedBundle = {
      ...bundle,
      unsavedBuffers: bundle.unsavedBuffers ?? [],
    };
    const result = await this.repo.importLocalStateBundle(normalizedBundle);
    await this.refreshStateFromRepo();
    this.notifySubscribers();
    return result;
  }

  // ==========================================================================
  // UI Preferences (Cleanly separated from durable storage per Section 4.2)
  // ==========================================================================

  setSelectedNotebook(notebookId: string | null): void {
    this.activeNotebookId = notebookId;
    this.cachedNotesState.selectedNotebookId = notebookId;
    this.notifySubscribers();
  }

  setSelectedNote(noteId: string | null): void {
    this.activeNoteId = noteId;
    this.cachedNotesState.selectedNoteId = noteId;
    this.notifySubscribers();
  }

  setNotebookSort(sort: NotesSort): void {
    this.notebookSort = sort;
    this.cachedNotesState.notebookSort = sort;
    this.notifySubscribers();
  }

  setNoteSort(sort: NotesSort): void {
    this.noteSort = sort;
    this.cachedNotesState.noteSort = sort;
    this.notifySubscribers();
  }

  setFilter(filter: NotesFilter): void {
    this.filter = filter;
    this.cachedNotesState.filter = filter;
    this.notifySubscribers();
  }

  /**
   * Closes the workspace and unbinds all active listeners and locks.
   */
  async close(): Promise<void> {
    this.listeners.clear();
    if (this.unsubscribeSaveSuccess) {
      this.unsubscribeSaveSuccess();
      this.unsubscribeSaveSuccess = null;
    }
    if (this.unsubscribeSaveError) {
      this.unsubscribeSaveError();
      this.unsubscribeSaveError = null;
    }
    if (this.unsubscribeRemoteSnapshot) {
      this.unsubscribeRemoteSnapshot();
      this.unsubscribeRemoteSnapshot = null;
    }
    await this.repo.getDatabase().close();
    this.isOpen = false;
    LocalWorkspace.instances.delete(this.userId);
  }

  // ==========================================================================
  // Internal State Refresh
  // ==========================================================================

  /**
   * Runs one read-and-write at a time across every tab of this browser, on what is really stored. Each tab
   * keeps the workspace in memory, so without this two tabs saving the same note would undo each other.
   * Does not nest: nothing inside `work` may call it again.
   */
  async exclusively<T>(work: () => Promise<T>): Promise<T> {
    await this.repo.initialize();
    const run = async () => {
      await this.repo.getDatabase().rehydrate();
      return work();
    };
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
    // In line within this tab first: a browser without locks still never mixes two writes of one tab.
    const mine = this.writing.then(() => (locks?.request ? locks.request(`notes-write:${this.userId}`, run) as Promise<T> : run()));
    this.writing = mine.catch(() => undefined);
    return mine;
  }

  private writing: Promise<unknown> = Promise.resolve();

  /** Tells the pages of this tab too that records changed under them. */
  async announce(): Promise<void> {
    await this.refreshStateFromRepo();
    this.notifySubscribers();
    for (const listener of this.externalChangeListeners) listener();
  }

  private async refreshStateFromRepo(): Promise<void> {
    const [notebooks, notes] = await Promise.all([
      this.repo.getAllNotebooks<NotebookRecord>(),
      this.repo.getAllNotes<NoteRecord>(),
    ]);

    const notebookEntities: NotebookEntity[] = notebooks.map((nb) => ({
      id: nb.id,
      title: nb.title,
      description: nb.description ?? '',
      color: nb.color,
      icon: nb.icon,
      favorite: Boolean(nb.favorite),
      archived: Boolean(nb.archived),
      collapsed: Boolean(nb.collapsed),
      createdAt: nb.createdAt ?? new Date().toISOString(),
      updatedAt: nb.updatedAt ?? nb.createdAt ?? new Date().toISOString(),
      order: nb.order ?? 0,
      ...(nb.examOn && { examOn: nb.examOn }),
      ...(nb.away && { away: true }),
      ...(nb.parentId && { parentId: nb.parentId }),
      ...(nb.capture && { capture: nb.capture }),
      ...(nb.noteStyle && { noteStyle: nb.noteStyle }),
    }));

    const noteDocuments: NoteDocument[] = notes.map((note) => {
      const rawNote = note as unknown as Record<string, unknown>;
      const base: NoteDocument = {
        id: note.id,
        notebookId: note.notebookId,
        title: note.title,
        ownerId: note.ownerId ?? null,
        tags: note.tags ?? [],
        favorite: Boolean(note.favorite),
        archived: Boolean(note.archived),
        ...(note.away && { away: true }),
        order: note.order ?? 0,
        createdAt: note.createdAt,
        updatedAt: note.updatedAt,
        contentType: note.contentType === 'kanban' ? 'kanban' : 'canvas',
        linkedConceptIds: Array.isArray(rawNote.linkedConceptIds) ? (rawNote.linkedConceptIds as string[]) : [],
        linkedResourceIds: Array.isArray(rawNote.linkedResourceIds) ? (rawNote.linkedResourceIds as string[]) : [],
        learningPathId: typeof rawNote.learningPathId === 'string' ? rawNote.learningPathId : null,
        revision: typeof rawNote.revision === 'number' ? rawNote.revision : null,
        ...(note.capture && { capture: note.capture }),
      };

      if (note.contentType === 'kanban' && note.kanbanData) {
        const board = toBoard(note.kanbanData);
        base.kanbanColumns = board.columns;
        base.kanbanCards = board.cards;
        if (Object.keys(board.board).length > 0) {
          base.kanbanBoard = board.board;
        }
      }

      return base;
    });

    const validNotebookId =
      this.activeNotebookId && notebookEntities.some((n) => n.id === this.activeNotebookId)
        ? this.activeNotebookId
        : notebookEntities[0]?.id ?? null;

    const validNoteId =
      this.activeNoteId && noteDocuments.some((n) => n.id === this.activeNoteId)
        ? this.activeNoteId
        : (noteDocuments.find((n) => n.notebookId === validNotebookId)?.id ?? null);

    this.activeNotebookId = validNotebookId;
    this.activeNoteId = validNoteId;

    this.cachedNotesState = {
      notebooks: notebookEntities,
      notes: noteDocuments,
      selectedNotebookId: validNotebookId,
      selectedNoteId: validNoteId,
      notebookSort: this.notebookSort,
      noteSort: this.noteSort,
      filter: this.filter,
    };

    // Calculate maximum generation from outbox
    const outbox = await this.repo.getPendingOutbox();
    let maxGen = this.generation;
    for (const entry of outbox) {
      if (entry.generation > maxGen) {
        maxGen = entry.generation;
      }
    }
    this.generation = maxGen;
  }
}

/**
 * Top-level factory function for obtaining LocalWorkspace instance.
 */
export function getLocalWorkspace(userId: string, options?: LocalWorkspaceOptions): LocalWorkspace {
  return LocalWorkspace.getLocalWorkspace(userId, options);
}
