/**
 * Production Personal Workspace Local Repository
 *
 * Promoted from `LocalWorkspaceRepository` prototype into production.
 * Implements local-first durability, atomic outbox transactions,
 * failure/quota recovery, cross-tab lock coordination, and live editor buffer management.
 *
 * Conforms to Evidence Artifact E4 (Frozen Local-First & GitHub Sync Contracts).
 */

import {
  PersonalWorkspaceDatabase,
  TabLockCoordinator,
  computeSha256,
  secureTimingSafeEqual,
} from './database';
import type {
  TransactionContext,
  StoreName,
  EntityType,
  MutationType,
  OutboxEntry,
  UnsavedEditorBuffer,
  SaveSuccessEvent,
  SaveErrorEvent,
  SaveResult,
  CommittedWorkspaceState,
  LocalStateExportBundle,
  PersonalWorkspaceDatabaseOptions,
} from './database';
import type {
  NotebookRecord,
  NoteRecord,
  CanvasNoteRecord,
  KanbanNoteRecord,
  KanbanCard,
  AssetRecord,
  ScheduleTaskRecord,
} from '@/src/modules/notes/shared/personal-workspace/contracts';
import {
  extractAssetsFromCanvasScene,
  extractAssetsFromKanbanCards,
} from '@/src/modules/notes/shared/personal-workspace/media';
import {
  canonicalJsonStringify,
  validateAssetRecord,
  validateWorkspaceAssetDependencies,
} from '@/src/modules/notes/shared/personal-workspace/serialization';

import { mergeNotes } from '@/src/modules/notes/shared/capture/mergeNotes';

export interface MigrationInventory {
  schemaVersion: 1;
  counts: { notebooks: number; notes: number; assets: number; schedules: number; pendingOutbox: number };
  hashes: Record<string, string>;
  assetBytes: number;
  serializedBytes: number;
}

export interface RecoverableRecordConflict {
  id: string;
  recoveredAutomatically: true;
  entityType: EntityType;
  entityId: string;
  baseCommitSha: string | null;
  remoteCommitSha: string | null;
  baseHash: string | null;
  localHash: string | null;
  remoteHash: string | null;
  localVersion: unknown;
  remoteVersion: unknown;
  detectedAt: string;
}

/** What a cloud or a folder held after this device's last sync with it: id -> hash. */
export interface CloudBase {
  storeId: string;
  notebooks: Record<string, string>;
  notes: Record<string, string>;
  assets: Record<string, string>;
  schedules: string | null;
}

/** A change that came from a cloud. `was` is the hash of what it replaces here, null when there was nothing. */
export type CloudChange =
  | { entityType: 'notebook' | 'note' | 'asset' | 'schedule'; id: string; was: string | null; record: { id: string } | null };

export type {
  StoreName,
  EntityType,
  MutationType,
  OutboxEntry,
  UnsavedEditorBuffer,
  SaveSuccessEvent,
  SaveErrorEvent,
  SaveResult,
  CommittedWorkspaceState,
  LocalStateExportBundle,
};

export {
  PersonalWorkspaceDatabase,
  TabLockCoordinator,
  computeSha256,
  secureTimingSafeEqual,
  FROZEN_OFFLINE_CAPABILITY_PROMISES,
  TransactionAbortError,
  QuotaExceededError,
} from './database';

export interface PersonalWorkspaceRepoOptions extends PersonalWorkspaceDatabaseOptions {
  tabId?: string;
}

export interface ImportBundleResult {
  importedCounts: {
    notebooks: number;
    notes: number;
    assets: number;
    schedules?: number;
    outbox: number;
    buffers: number;
    conflicts: number;
  };
}

const VOLATILE_CANVAS_APP_STATE_KEYS = new Set<string>([
  'width',
  'height',
  'offsetLeft',
  'offsetTop',
  'name',
  'cursorButton',
  'editingElement',
  'resizingElement',
  'multiElement',
  'selectionElement',
  'editingGroupId',
  'editingLinearElement',
  'selectedElementIds',
  'selectedGroupIds',
  'selectedLinearElement',
  'previousSelectedElementIds',
  'hoveredElementIds',
  'frameToHighlight',
  'elementsToHighlight',
  'activeEmbeddable',
  'Collaborators',
  'collaborators',
  'isBindingEnabled',
  'startBoundElement',
  'suggestedBindings',
  'toast',
  'contextMenu',
  'openMenu',
  'openPopup',
  'openSidebar',
  'openDialog',
  'isSidebarDocked',
  'lastPointerDownWith',
  'penDetected',
  'penMode',
  'isResizing',
  'isRotating',
  'isLoading',
  'errorMessage',
  'fileHandle',
  'stats',
  'pasteDialog',
  'pendingImageElementId',
  'newElement',
  'draggingElement',
  'snapLines',
  'originSnapOffset',
]);

export function sanitizeCanvasAppStateForStorage(appState: unknown): Record<string, unknown> {
  if (!appState || typeof appState !== 'object' || Array.isArray(appState)) {
    return {};
  }
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(appState as Record<string, unknown>)) {
    if (VOLATILE_CANVAS_APP_STATE_KEYS.has(key)) continue;
    if (typeof value === 'function') continue;
    clean[key] = value;
  }
  return clean;
}

function normalizeRecordForComparison(record: unknown): string {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return canonicalJsonStringify(record);
  }
  const raw = record as Record<string, unknown>;
  const clone: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'updatedAt') continue;
    if (k === 'canvasData' && v && typeof v === 'object' && !Array.isArray(v)) {
      const cd = v as Record<string, unknown>;
      const rawElements = Array.isArray(cd.elements) ? cd.elements : [];
      const normalizedElements = rawElements
        .filter((el): el is Record<string, unknown> => Boolean(el && typeof el === 'object' && !(el as Record<string, unknown>).isDeleted))
        .map((el) => {
          const elClone: Record<string, unknown> = {};
          for (const [ek, ev] of Object.entries(el)) {
            if (ek === 'versionNonce' || ek === 'updated' || ek === 'seed') continue;
            elClone[ek] = ev;
          }
          return elClone;
        });
      clone.canvasData = {
        ...cd,
        elements: normalizedElements,
        appState: sanitizeCanvasAppStateForStorage(cd.appState),
      };
      continue;
    }
    clone[k] = v;
  }
  return canonicalJsonStringify(clone);
}

function coalescePendingOutboxEntry(
  ctx: { getAll: <R>(store: StoreName) => R[]; delete: (store: StoreName, key: string) => void; put: (store: StoreName, key: string, value: unknown) => void },
  entry: OutboxEntry,
): void {
  if (entry.mutationType === 'update') {
    for (const existing of ctx.getAll<OutboxEntry>('outbox')) {
      if (
        existing.status === 'pending' &&
        existing.entityType === entry.entityType &&
        existing.entityId === entry.entityId &&
        existing.mutationType === 'update'
      ) {
        ctx.delete('outbox', existing.id);
      }
    }
  }
  ctx.put('outbox', entry.id, entry);
}

export class PersonalWorkspaceRepository {
  readonly userId: string;
  readonly storageName: string;
  private engine: PersonalWorkspaceDatabase;
  private lockCoordinator: TabLockCoordinator;
  private saveSuccessListeners: Array<(event: SaveSuccessEvent) => void> = [];
  private remoteSnapshotListeners: Array<() => void> = [];
  private saveErrorListeners: Array<(event: SaveErrorEvent) => void> = [];
  private memoryEditorBuffers = new Map<string, UnsavedEditorBuffer>();
  private currentGeneration = 0;
  private generationSeed: Promise<void> | null = null;

  constructor(userId: string, options: PersonalWorkspaceRepoOptions = {}) {
    if (!userId || userId.trim() === '') {
      throw new Error('User ID is required for account-scoped repository');
    }
    this.userId = userId;
    this.storageName = `workspace_${userId}`;
    this.engine = new PersonalWorkspaceDatabase(this.storageName, options);
    this.lockCoordinator = new TabLockCoordinator(this.storageName, options.tabId);
  }

  getLockCoordinator(): TabLockCoordinator {
    return this.lockCoordinator;
  }

  /**
   * Outbox generations must keep increasing across page loads, otherwise
   * acknowledgeOutboxUpTo() could acknowledge new mutations that reuse old numbers.
   */
  private seedGeneration(): Promise<void> {
    if (!this.generationSeed) {
      this.generationSeed = this.engine
        .runTransaction(['outbox'], 'readonly', (ctx) => {
          let max = 0;
          for (const entry of ctx.getAll<OutboxEntry>('outbox')) {
            if (typeof entry.generation === 'number' && entry.generation > max) max = entry.generation;
          }
          return max;
        })
        .then((max) => {
          this.currentGeneration = Math.max(this.currentGeneration, max);
        })
        .catch((err) => {
          this.generationSeed = null;
          throw err;
        });
    }
    return this.generationSeed;
  }

  getPersistenceError(): Error | null {
    return this.engine.getPersistenceError();
  }

  getDatabase(): PersonalWorkspaceDatabase {
    return this.engine;
  }

  async initialize(): Promise<void> {
    await this.engine.initialize();
  }

  onSaveSuccess(callback: (event: SaveSuccessEvent) => void): () => void {
    this.saveSuccessListeners.push(callback);
    return () => {
      this.saveSuccessListeners = this.saveSuccessListeners.filter((cb) => cb !== callback);
    };
  }

  onRemoteSnapshotApplied(callback: () => void): () => void {
    this.remoteSnapshotListeners.push(callback);
    return () => {
      this.remoteSnapshotListeners = this.remoteSnapshotListeners.filter((listener) => listener !== callback);
    };
  }

  onSaveError(callback: (event: SaveErrorEvent) => void): () => void {
    this.saveErrorListeners.push(callback);
    return () => {
      this.saveErrorListeners = this.saveErrorListeners.filter((cb) => cb !== callback);
    };
  }

  // Simulation controls for quota and failure injection testing
  setSimulateFailure(fail: boolean, error?: Error): void {
    this.engine.setSimulateFailure(fail, error);
  }

  setSimulateQuotaExceeded(fail: boolean): void {
    this.engine.setSimulateQuotaExceeded(fail);
  }

  setQuotaBytes(bytes: number): void {
    this.engine.setQuotaBytes(bytes);
  }

  // ==========================================================================
  // Atomic Outbox Operations
  // ==========================================================================

  /**
   * Atomically saves a notebook and queues a corresponding outbox mutation.
   * If transaction fails or aborts, neither the notebook nor the outbox entry is written,
   * and save success is NEVER emitted.
   */
  async saveNotebookAtomic<T extends { id: string } = NotebookRecord>(
    notebook: T,
    mutationType: MutationType = 'create',
  ): Promise<SaveResult> {
    await this.seedGeneration();
    const timestamp = new Date().toISOString();
    const outboxId = `outbox-nb-${notebook.id}-${Date.now()}`;
    const outboxEntry: OutboxEntry = {
      id: outboxId,
      clientTimestamp: timestamp,
      mutationType,
      entityType: 'notebook',
      entityId: notebook.id,
      payload: structuredClone(notebook),
      status: 'pending',
      retryCount: 0,
      generation: ++this.currentGeneration,
    };

    try {
      let didMutate = true;
      let existingOutboxId: string | null = null;
      await this.engine.runTransaction(
        ['notebooks', 'outbox'],
        'readwrite',
        (ctx) => {
          const existing = ctx.get<T>('notebooks', notebook.id);
          if (existing && normalizeRecordForComparison(existing) === normalizeRecordForComparison(notebook)) {
            didMutate = false;
            const prevOutbox = ctx
              .getAll<OutboxEntry>('outbox')
              .find((e) => e.status === 'pending' && e.entityType === 'notebook' && e.entityId === notebook.id);
            existingOutboxId = prevOutbox?.id ?? null;
            return;
          }
          ctx.put('notebooks', notebook.id, notebook);
          coalescePendingOutboxEntry(ctx, outboxEntry);
        },
      );

      if (!didMutate) {
        return {
          ok: true,
          committedAt: timestamp,
          outboxEntryId: existingOutboxId,
        };
      }

      // EMIT SAVE SUCCESS ONLY AFTER SUCCESSFUL COMMIT
      const event: SaveSuccessEvent = {
        entityType: 'notebook',
        entityId: notebook.id,
        outboxId,
        timestamp,
      };
      for (const listener of this.saveSuccessListeners) {
        try {
          listener(event);
        } catch {}
      }

      this.lockCoordinator.broadcast({
        type: 'WORKSPACE_MUTATED',
        tabId: this.lockCoordinator.tabId,
        entityType: 'notebook',
        entityId: notebook.id,
      });

      return {
        ok: true,
        committedAt: timestamp,
        outboxEntryId: outboxId,
      };
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      const errorEvent: SaveErrorEvent = {
        entityType: 'notebook',
        entityId: notebook.id,
        error,
        rolledBack: true,
      };
      for (const listener of this.saveErrorListeners) {
        try {
          listener(errorEvent);
        } catch {}
      }

      return {
        ok: false,
        committedAt: null,
        outboxEntryId: null,
        error: error.message,
      };
    }
  }

  /**
   * Atomically saves a canvas note, all referenced assets, and outbox mutations.
   * Commits in one transaction across `notes`, `assets`, `outbox`, and `editor_buffers`.
   */
  async saveCanvasNoteAtomic<
    TNote extends { id: string } = CanvasNoteRecord,
    TAsset extends { id: string } = AssetRecord,
  >(
    note: TNote,
    assets: TAsset[] = [],
    mutationType: MutationType = 'create',
  ): Promise<SaveResult> {
    await this.seedGeneration();
    const timestamp = new Date().toISOString();
    const outboxId = `outbox-canvas-${note.id}-${Date.now()}`;

    const effectiveAssets: TAsset[] = [...assets];
    let noteToSave = note;

    const rawNote = note as Record<string, unknown>;
    const rawCanvasData = rawNote?.canvasData as { elements?: Array<Record<string, unknown>>; files?: Record<string, unknown> } | undefined;
    if (rawCanvasData && (rawCanvasData.elements || rawCanvasData.files)) {
      const { sanitizedScene, extractedAssets } = extractAssetsFromCanvasScene({
        elements: rawCanvasData.elements,
        files: rawCanvasData.files,
      });

      if (extractedAssets.length > 0) {
        for (const ea of extractedAssets) {
          if (!effectiveAssets.some((a) => a.id === ea.id || ('hash' in a && (a as { hash?: string }).hash === ea.hash))) {
            effectiveAssets.push(ea as unknown as TAsset);
          }
        }
        noteToSave = {
          ...note,
          canvasData: {
            ...rawCanvasData,
            elements: sanitizedScene.elements,
            files: sanitizedScene.files,
          },
        };
      }
    }

    const noteOutboxEntry: OutboxEntry = {
      id: outboxId,
      clientTimestamp: timestamp,
      mutationType,
      entityType: 'note',
      entityId: noteToSave.id,
      payload: structuredClone(noteToSave),
      status: 'pending',
      retryCount: 0,
      generation: ++this.currentGeneration,
    };

    try {
      let didMutate = true;
      let existingOutboxId: string | null = null;
      await this.engine.runTransaction(
        ['notes', 'assets', 'outbox', 'editor_buffers'],
        'readwrite',
        (ctx) => {
          const existingNote = ctx.get<TNote>('notes', noteToSave.id);
          const allAssetsUnchanged = effectiveAssets.every((asset) => {
            const existingAsset = ctx.get<{ id: string; hash?: string }>('assets', asset.id);
            const incomingHash = (asset as { hash?: string }).hash;
            return Boolean(existingAsset && (!incomingHash || existingAsset.hash === incomingHash));
          });

          if (
            existingNote &&
            allAssetsUnchanged &&
            normalizeRecordForComparison(existingNote) === normalizeRecordForComparison(noteToSave)
          ) {
            didMutate = false;
            ctx.delete('editor_buffers', noteToSave.id);
            const prevOutbox = ctx
              .getAll<OutboxEntry>('outbox')
              .find((e) => e.status === 'pending' && e.entityType === 'note' && e.entityId === noteToSave.id);
            existingOutboxId = prevOutbox?.id ?? null;
            return;
          }

          ctx.put('notes', noteToSave.id, noteToSave);

          for (const asset of effectiveAssets) {
            const existingAsset = ctx.get<{ id: string; hash?: string }>('assets', asset.id);
            const incomingHash = (asset as { hash?: string }).hash;
            if (existingAsset && incomingHash && existingAsset.hash === incomingHash) {
              continue;
            }
            ctx.put('assets', asset.id, asset);
            const assetOutboxId = `outbox-asset-${asset.id}-${Date.now()}`;
            const assetEntry: OutboxEntry = {
              id: assetOutboxId,
              clientTimestamp: timestamp,
              mutationType: 'create',
              entityType: 'asset',
              entityId: asset.id,
              payload: structuredClone(asset),
              status: 'pending',
              retryCount: 0,
              generation: ++this.currentGeneration,
            };
            ctx.put('outbox', assetOutboxId, assetEntry);
          }

          coalescePendingOutboxEntry(ctx, noteOutboxEntry);
          ctx.delete('editor_buffers', noteToSave.id);
        },
      );

      this.memoryEditorBuffers.delete(noteToSave.id);

      if (!didMutate) {
        return {
          ok: true,
          committedAt: timestamp,
          outboxEntryId: existingOutboxId,
        };
      }

      const event: SaveSuccessEvent = {
        entityType: 'note',
        entityId: noteToSave.id,
        outboxId,
        timestamp,
      };
      for (const listener of this.saveSuccessListeners) {
        try {
          listener(event);
        } catch {}
      }

      this.lockCoordinator.broadcast({
        type: 'WORKSPACE_MUTATED',
        tabId: this.lockCoordinator.tabId,
        entityType: 'note',
        entityId: noteToSave.id,
      });

      return {
        ok: true,
        committedAt: timestamp,
        outboxEntryId: outboxId,
      };
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      const errorEvent: SaveErrorEvent = {
        entityType: 'note',
        entityId: note.id,
        error,
        rolledBack: true,
      };
      for (const listener of this.saveErrorListeners) {
        try {
          listener(errorEvent);
        } catch {}
      }

      return {
        ok: false,
        committedAt: null,
        outboxEntryId: null,
        error: error.message,
      };
    }
  }

  /**
   * Atomically saves a kanban note and queues outbox mutation.
   * Extracts any embedded card covers/attachments to assets store.
   */
  async saveKanbanNoteAtomic<T extends { id: string } = KanbanNoteRecord>(
    note: T,
    mutationType: MutationType = 'create',
  ): Promise<SaveResult> {
    await this.seedGeneration();
    const timestamp = new Date().toISOString();
    const outboxId = `outbox-kanban-${note.id}-${Date.now()}`;

    const rawNote = note as Record<string, unknown>;
    let noteToSave = note;
    const extractedAssetsToSave: AssetRecord[] = [];
    const rawKanbanData = rawNote?.kanbanData as { cards?: KanbanCard[]; [k: string]: unknown } | undefined;

    if (rawKanbanData?.cards && Array.isArray(rawKanbanData.cards)) {
      const { cleanCards, extractedAssets } = extractAssetsFromKanbanCards(rawKanbanData.cards);
      if (extractedAssets.length > 0) {
        extractedAssetsToSave.push(...extractedAssets);
        noteToSave = {
          ...note,
          kanbanData: {
            ...rawKanbanData,
            cards: cleanCards,
          },
        };
      }
    }

    const outboxEntry: OutboxEntry = {
      id: outboxId,
      clientTimestamp: timestamp,
      mutationType,
      entityType: 'note',
      entityId: noteToSave.id,
      payload: structuredClone(noteToSave),
      status: 'pending',
      retryCount: 0,
      generation: ++this.currentGeneration,
    };

    try {
      let didMutate = true;
      let existingOutboxId: string | null = null;
      await this.engine.runTransaction(
        ['notes', 'assets', 'outbox', 'editor_buffers'],
        'readwrite',
        (ctx) => {
          const existingNote = ctx.get<T>('notes', noteToSave.id);
          const allAssetsUnchanged = extractedAssetsToSave.every((asset) => {
            const existingAsset = ctx.get<{ id: string; hash?: string }>('assets', asset.id);
            return Boolean(existingAsset && existingAsset.hash === asset.hash);
          });

          if (
            existingNote &&
            allAssetsUnchanged &&
            normalizeRecordForComparison(existingNote) === normalizeRecordForComparison(noteToSave)
          ) {
            didMutate = false;
            ctx.delete('editor_buffers', noteToSave.id);
            const prevOutbox = ctx
              .getAll<OutboxEntry>('outbox')
              .find((e) => e.status === 'pending' && e.entityType === 'note' && e.entityId === noteToSave.id);
            existingOutboxId = prevOutbox?.id ?? null;
            return;
          }

          ctx.put('notes', noteToSave.id, noteToSave);

          for (const asset of extractedAssetsToSave) {
            const existingAsset = ctx.get<{ id: string; hash?: string }>('assets', asset.id);
            if (existingAsset && existingAsset.hash === asset.hash) {
              continue;
            }
            ctx.put('assets', asset.id, asset);
            const assetOutboxId = `outbox-asset-${asset.id}-${Date.now()}`;
            const assetEntry: OutboxEntry = {
              id: assetOutboxId,
              clientTimestamp: timestamp,
              mutationType: 'create',
              entityType: 'asset',
              entityId: asset.id,
              payload: structuredClone(asset),
              status: 'pending',
              retryCount: 0,
              generation: ++this.currentGeneration,
            };
            ctx.put('outbox', assetOutboxId, assetEntry);
          }

          coalescePendingOutboxEntry(ctx, outboxEntry);
          ctx.delete('editor_buffers', noteToSave.id);
        },
      );

      this.memoryEditorBuffers.delete(noteToSave.id);

      if (!didMutate) {
        return {
          ok: true,
          committedAt: timestamp,
          outboxEntryId: existingOutboxId,
        };
      }

      const event: SaveSuccessEvent = {
        entityType: 'note',
        entityId: noteToSave.id,
        outboxId,
        timestamp,
      };
      for (const listener of this.saveSuccessListeners) {
        try {
          listener(event);
        } catch {}
      }

      this.lockCoordinator.broadcast({
        type: 'WORKSPACE_MUTATED',
        tabId: this.lockCoordinator.tabId,
        entityType: 'note',
        entityId: noteToSave.id,
      });

      return {
        ok: true,
        committedAt: timestamp,
        outboxEntryId: outboxId,
      };
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      const errorEvent: SaveErrorEvent = {
        entityType: 'note',
        entityId: note.id,
        error,
        rolledBack: true,
      };
      for (const listener of this.saveErrorListeners) {
        try {
          listener(errorEvent);
        } catch {}
      }

      return {
        ok: false,
        committedAt: null,
        outboxEntryId: null,
        error: error.message,
      };
    }
  }

  /**
   * Atomically saves a schedule/reminder task and records an outbox mutation.
   */
  async saveScheduleTaskAtomic(
    task: ScheduleTaskRecord,
    mutationType: MutationType = 'create',
  ): Promise<SaveResult> {
    await this.seedGeneration();
    const timestamp = new Date().toISOString();
    const outboxId = `outbox-sched-${task.id}-${Date.now()}`;
    const outboxEntry: OutboxEntry = {
      id: outboxId,
      clientTimestamp: timestamp,
      mutationType,
      entityType: 'schedule',
      entityId: task.id,
      payload: structuredClone(task),
      status: 'pending',
      retryCount: 0,
      generation: ++this.currentGeneration,
    };

    try {
      let didMutate = true;
      let existingOutboxId: string | null = null;
      await this.engine.runTransaction(
        ['schedules', 'outbox'],
        'readwrite',
        (ctx) => {
          const existing = ctx.get<ScheduleTaskRecord>('schedules', task.id);
          if (existing && normalizeRecordForComparison(existing) === normalizeRecordForComparison(task)) {
            didMutate = false;
            const prevOutbox = ctx
              .getAll<OutboxEntry>('outbox')
              .find((e) => e.status === 'pending' && e.entityType === 'schedule' && e.entityId === task.id);
            existingOutboxId = prevOutbox?.id ?? null;
            return;
          }
          ctx.put('schedules', task.id, task);
          coalescePendingOutboxEntry(ctx, outboxEntry);
        },
      );

      if (!didMutate) {
        return {
          ok: true,
          committedAt: timestamp,
          outboxEntryId: existingOutboxId,
        };
      }

      const event: SaveSuccessEvent = {
        entityType: 'schedule',
        entityId: task.id,
        outboxId,
        timestamp,
      };
      for (const listener of this.saveSuccessListeners) {
        try {
          listener(event);
        } catch {}
      }

      this.lockCoordinator.broadcast({
        type: 'WORKSPACE_MUTATED',
        tabId: this.lockCoordinator.tabId,
        entityType: 'schedule',
        entityId: task.id,
      });

      return {
        ok: true,
        committedAt: timestamp,
        outboxEntryId: outboxId,
      };
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      const errorEvent: SaveErrorEvent = {
        entityType: 'schedule',
        entityId: task.id,
        error,
        rolledBack: true,
      };
      for (const listener of this.saveErrorListeners) {
        try {
          listener(errorEvent);
        } catch {}
      }

      return {
        ok: false,
        committedAt: null,
        outboxEntryId: null,
        error: error.message,
      };
    }
  }

  async getScheduleTask(id: string): Promise<ScheduleTaskRecord | null> {
    return this.engine.runTransaction(['schedules'], 'readonly', (ctx) => {
      return ctx.get<ScheduleTaskRecord>('schedules', id) || null;
    });
  }

  async getAllScheduleTasks(): Promise<ScheduleTaskRecord[]> {
    return this.engine.runTransaction(['schedules'], 'readonly', (ctx) => {
      return ctx.getAll<ScheduleTaskRecord>('schedules');
    });
  }

  async listScheduleTasks(): Promise<ScheduleTaskRecord[]> {
    return this.getAllScheduleTasks();
  }

  async deleteScheduleTaskAtomic(id: string): Promise<SaveResult> {
    return this.deleteEntityAtomic('schedule', id);
  }

  /**
   * Atomically deletes an entity and records a delete mutation in outbox.
   */
  async deleteEntityAtomic(
    entityType: EntityType,
    entityId: string,
  ): Promise<SaveResult> {
    await this.seedGeneration();
    const timestamp = new Date().toISOString();
    const outboxId = `outbox-del-${entityId}-${Date.now()}`;
    const targetStore: StoreName =
      entityType === 'notebook'
        ? 'notebooks'
        : entityType === 'note'
        ? 'notes'
        : entityType === 'schedule'
        ? 'schedules'
        : 'assets';

    const outboxEntry: OutboxEntry = {
      id: outboxId,
      clientTimestamp: timestamp,
      mutationType: 'delete',
      entityType,
      entityId,
      payload: null,
      status: 'pending',
      retryCount: 0,
      generation: ++this.currentGeneration,
    };

    try {
      await this.engine.runTransaction([targetStore, 'outbox'], 'readwrite', (ctx) => {
        ctx.delete(targetStore, entityId);
        ctx.put('outbox', outboxId, outboxEntry);
      });

      this.lockCoordinator.broadcast({
        type: 'WORKSPACE_MUTATED',
        tabId: this.lockCoordinator.tabId,
        entityType,
        entityId,
      });

      return { ok: true, committedAt: timestamp, outboxEntryId: outboxId };
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      return { ok: false, committedAt: null, outboxEntryId: null, error: error.message };
    }
  }

  // ==========================================================================
  // Reading & Querying
  // ==========================================================================

  async getNotebook<T = NotebookRecord>(id: string): Promise<T | null> {
    return this.engine.runTransaction(['notebooks'], 'readonly', (ctx) => {
      return ctx.get<T>('notebooks', id) || null;
    });
  }

  async getAllNotebooks<T = NotebookRecord>(): Promise<T[]> {
    return this.engine.runTransaction(['notebooks'], 'readonly', (ctx) => {
      return ctx.getAll<T>('notebooks');
    });
  }

  async listNotebooks<T = NotebookRecord>(): Promise<T[]> {
    return this.getAllNotebooks<T>();
  }

  async getNote<T = NoteRecord>(id: string): Promise<T | null> {
    return this.engine.runTransaction(['notes'], 'readonly', (ctx) => {
      return ctx.get<T>('notes', id) || null;
    });
  }

  async getAllNotes<T = NoteRecord>(): Promise<T[]> {
    return this.engine.runTransaction(['notes'], 'readonly', (ctx) => {
      return ctx.getAll<T>('notes');
    });
  }

  async listNotes<T = NoteRecord>(): Promise<T[]> {
    return this.getAllNotes<T>();
  }

  async getAsset<T = AssetRecord>(id: string): Promise<T | null> {
    return this.engine.runTransaction(['assets'], 'readonly', (ctx) => {
      return ctx.get<T>('assets', id) || null;
    });
  }

  async getAllAssets<T = AssetRecord>(): Promise<T[]> {
    return this.engine.runTransaction(['assets'], 'readonly', (ctx) => {
      return ctx.getAll<T>('assets');
    });
  }

  async listAssets<T = AssetRecord>(): Promise<T[]> {
    return this.getAllAssets<T>();
  }

  async saveAsset<T extends { id: string } = AssetRecord>(asset: T): Promise<void> {
    await this.engine.runTransaction(['assets'], 'readwrite', (ctx) => {
      ctx.put('assets', asset.id, asset);
    });
  }

  async getPendingOutbox(): Promise<OutboxEntry[]> {
    return this.engine.runTransaction(['outbox'], 'readonly', (ctx) => {
      const all = ctx.getAll<OutboxEntry>('outbox');
      return all
        .filter((entry) => entry.status === 'pending' || entry.status === 'in_flight')
        .sort((a, b) => a.clientTimestamp.localeCompare(b.clientTimestamp));
    });
  }

  async listOutbox(): Promise<OutboxEntry[]> {
    return this.getPendingOutbox();
  }

  /**
   * Alias for getPendingOutbox conforming to client sync coordinator interface.
   */
  async getPendingOutboxMutations(): Promise<OutboxEntry[]> {
    return this.getPendingOutbox();
  }

  async getSyncSnapshot(): Promise<{
    notebooks: NotebookRecord[];
    notes: NoteRecord[];
    assets: AssetRecord[];
    schedules: ScheduleTaskRecord[];
    outbox: OutboxEntry[];
  }> {
    return this.engine.runTransaction(
      ['notebooks', 'notes', 'assets', 'schedules', 'outbox'],
      'readonly',
      (ctx) => ({
        notebooks: ctx.getAll<NotebookRecord>('notebooks'),
        notes: ctx.getAll<NoteRecord>('notes'),
        assets: ctx.getAll<AssetRecord>('assets'),
        schedules: ctx.getAll<ScheduleTaskRecord>('schedules'),
        outbox: ctx.getAll<OutboxEntry>('outbox')
          .filter((entry) => entry.status === 'pending' || entry.status === 'in_flight')
          .sort((a, b) => a.clientTimestamp.localeCompare(b.clientTimestamp)),
      }),
    );
  }

  async getMigrationInventory(): Promise<MigrationInventory> {
    const snapshot = await this.getSyncSnapshot();
    const assets = snapshot.assets.map((asset) => validateAssetRecord(asset, { isChunked: true }));
    validateWorkspaceAssetDependencies(snapshot.notes, assets);
    const records = [...snapshot.notebooks, ...snapshot.notes, ...assets, ...snapshot.schedules];
    const hashes: Record<string, string> = {};
    for (const [type, items] of Object.entries({
      notebook: snapshot.notebooks, note: snapshot.notes, asset: assets, schedule: snapshot.schedules,
    })) {
      for (const record of items) hashes[`${type}:${record.id}`] = computeSha256(canonicalJsonStringify(record));
    }
    return {
      schemaVersion: 1,
      counts: {
        notebooks: snapshot.notebooks.length,
        notes: snapshot.notes.length,
        assets: assets.length,
        schedules: snapshot.schedules.length,
        pendingOutbox: snapshot.outbox.length,
      },
      hashes,
      assetBytes: assets.reduce((total, asset) => total + asset.byteLength, 0),
      serializedBytes: new TextEncoder().encode(canonicalJsonStringify(records)).byteLength,
    };
  }

  async acknowledgeOutboxUpTo(generation: number): Promise<void> {
    await this.engine.runTransaction(['outbox'], 'readwrite', (ctx) => {
      const all = ctx.getAll<OutboxEntry>('outbox');
      for (const entry of all) {
        if (entry.generation <= generation) {
          ctx.delete('outbox', entry.id);
        }
      }
    });
  }

  /**
   * Acknowledges and removes an explicit batch of outbox mutation IDs.
   * Conforms to generational and CAS sync coordinator ACK semantics.
   */
  async acknowledgeOutboxBatch(batchEntryIds: string[]): Promise<void> {
    return this.acknowledgePublishedBatch(batchEntryIds);
  }

  async acknowledgePublishedBatch(batchEntryIds: string[], remoteCommitSha?: string): Promise<void> {
    if ((!batchEntryIds || batchEntryIds.length === 0) && remoteCommitSha === undefined) return;
    const idSet = new Set(batchEntryIds || []);
    const stores: StoreName[] = remoteCommitSha === undefined ? ['outbox'] : ['outbox', 'metadata'];
    await this.engine.runTransaction(stores, 'readwrite', (ctx) => {
      for (const id of idSet) {
        ctx.delete('outbox', id);
      }
      if (remoteCommitSha !== undefined) {
        ctx.put('metadata', 'githubRemoteCommitSha', {
          key: 'githubRemoteCommitSha',
          value: remoteCommitSha,
          updatedAt: new Date().toISOString(),
        });
      }
    });
  }

  async getRemoteBaseCommitSha(): Promise<string | null> {
    return this.engine.runTransaction(['metadata'], 'readonly', (ctx) => {
      const value = ctx.get<{ value?: unknown }>('metadata', 'githubRemoteCommitSha')?.value;
      return typeof value === 'string' ? value : null;
    });
  }

  /** Queues a record that is already stored here, so the next publish sends it. */
  private queueStored(ctx: TransactionContext, entityType: EntityType, record: { id: string }): void {
    const id = `outbox-kept-${entityType}-${record.id}-${Date.now()}`;
    ctx.put('outbox', id, {
      id, clientTimestamp: new Date().toISOString(), mutationType: 'create', entityType, entityId: record.id,
      payload: structuredClone(record), status: 'pending', retryCount: 0, generation: ++this.currentGeneration,
    } satisfies OutboxEntry);
  }

  /** Adds copies of records from elsewhere. Whatever is here already under the same id stays as it is. */
  async addRecords(records: { notebooks: NotebookRecord[]; notes: NoteRecord[]; assets: AssetRecord[] }): Promise<void> {
    await this.seedGeneration();
    await this.engine.runTransaction(['notebooks', 'notes', 'assets', 'outbox'], 'readwrite', (ctx) => {
      const add = (store: StoreName, entityType: EntityType, items: Array<{ id: string }>) => {
        for (const item of items) {
          if (ctx.get(store, item.id)) continue;
          ctx.put(store, item.id, item);
          this.queueStored(ctx, entityType, item);
        }
      };
      add('notebooks', 'notebook', records.notebooks);
      add('assets', 'asset', records.assets);
      add('notes', 'note', records.notes);
    });
    for (const note of records.notes) {
      this.lockCoordinator.broadcast({ type: 'WORKSPACE_MUTATED', tabId: this.lockCoordinator.tabId, entityType: 'note', entityId: note.id });
      for (const listener of this.saveSuccessListeners) {
        listener({ entityType: 'note', entityId: note.id, outboxId: '', timestamp: new Date().toISOString() });
      }
    }
  }

  /**
   * Applies a complete verified remote snapshot. Clean local records follow the remote, deletions too, but only
   * while it is the same repository: after a switch everything here is kept and queued for the new one.
   */
  async applyRemoteSnapshot(
    snapshot: {
      notebooks: NotebookRecord[];
      notes: NoteRecord[];
      assets: AssetRecord[];
      schedules: ScheduleTaskRecord[];
    },
    remoteCommitSha: string | null,
    repoFullName?: string,
  ): Promise<RecoverableRecordConflict[]> {
    await this.seedGeneration();
    const conflicts = await this.engine.runTransaction(
      ['notebooks', 'notes', 'assets', 'schedules', 'outbox', 'metadata', 'conflicts'],
      'readwrite',
      (ctx) => {
        const storeByType: Record<EntityType, StoreName> = {
          notebook: 'notebooks', note: 'notes', asset: 'assets', schedule: 'schedules',
        };
        const remoteByType: Record<EntityType, Array<{ id: string }>> = {
          notebook: snapshot.notebooks,
          note: snapshot.notes,
          asset: snapshot.assets,
          schedule: snapshot.schedules,
        };
        const hashRecord = (record: unknown) => computeSha256(canonicalJsonStringify(record));
        const previousCommit = ctx.get<{ value?: string | null }>('metadata', 'githubRemoteCommitSha')?.value ?? null;
        let previousBase = ctx.get<{ value?: Partial<Record<EntityType, Record<string, string>>> }>(
          'metadata', 'githubRemoteRecordHashes',
        )?.value || {};

        if (repoFullName) {
          const knownRepo = ctx.get<{ value?: string }>('metadata', 'githubRepoFullName')?.value;
          // Devices that synced before the repository was written down: another one shares no record with the last pull.
          const sharesRecords = () => (Object.keys(remoteByType) as EntityType[]).some((type) =>
            remoteByType[type].some((record) => previousBase[type]?.[record.id] !== undefined));
          const moved = knownRepo ? knownRepo.toLowerCase() !== repoFullName.toLowerCase() : previousCommit !== null && !sharesRecords();
          if (moved) {
            const queued = new Set(ctx.getAll<OutboxEntry>('outbox')
              .filter((entry) => entry.status === 'pending' || entry.status === 'in_flight')
              .map((entry) => `${entry.entityType}:${entry.entityId}`));
            for (const entityType of Object.keys(remoteByType) as EntityType[]) {
              const remoteHashes = new Map(remoteByType[entityType].map((record) => [record.id, hashRecord(record)]));
              for (const local of ctx.getAll<{ id: string }>(storeByType[entityType])) {
                if (!queued.has(`${entityType}:${local.id}`) && remoteHashes.get(local.id) !== hashRecord(local)) {
                  this.queueStored(ctx, entityType, local);
                }
              }
            }
            previousBase = {};
          }
          ctx.put('metadata', 'githubRepoFullName', {
            key: 'githubRepoFullName', value: repoFullName, updatedAt: new Date().toISOString(),
          });
        }

        const dirtyIds = new Map<EntityType, Set<string>>();
        for (const mutation of ctx.getAll<OutboxEntry>('outbox')) {
          if (mutation.status !== 'pending' && mutation.status !== 'in_flight') continue;
          const ids = dirtyIds.get(mutation.entityType) || new Set<string>();
          ids.add(mutation.entityId);
          dirtyIds.set(mutation.entityType, ids);
        }

        const conflictRecords: RecoverableRecordConflict[] = [];
        for (const [entityType, ids] of dirtyIds) {
          const remoteById = new Map(remoteByType[entityType].map((record) => [record.id, record]));
          for (const entityId of ids) {
            const baseHash = previousBase[entityType]?.[entityId] ?? null;
            const localVersion = ctx.get<{ id: string }>(storeByType[entityType], entityId) ?? null;
            const remoteVersion = remoteById.get(entityId) ?? null;
            const localHash = localVersion ? hashRecord(localVersion) : null;
            const remoteHash = remoteVersion ? hashRecord(remoteVersion) : null;
            if (localHash === remoteHash || localHash === baseHash || remoteHash === baseHash) continue;
            // Both devices only kept things from lessons: put them together instead of asking.
            const merged = entityType === 'note' ? mergeNotes(localVersion as NoteRecord | null, remoteVersion as NoteRecord | null) : null;
            if (merged) {
              ctx.put('notes', entityId, merged);
              for (const entry of ctx.getAll<OutboxEntry>('outbox')) {
                if (entry.entityType === 'note' && entry.entityId === entityId && entry.status === 'pending') ctx.delete('outbox', entry.id);
              }
              this.queueStored(ctx, 'note', merged);
              continue;
            }

            const conflictId = `race-${computeSha256(`${entityType}:${entityId}:${baseHash}:${localHash}:${remoteHash}`)}`;
            const conflict: RecoverableRecordConflict = {
              id: conflictId,
              recoveredAutomatically: true,
              entityType,
              entityId,
              baseCommitSha: previousCommit,
              remoteCommitSha,
              baseHash,
              localHash,
              remoteHash,
              localVersion,
              remoteVersion,
              detectedAt: new Date().toISOString(),
            };
            ctx.put('conflicts', conflictId, conflict);
            conflictRecords.push(conflict);
          }
        }

        const reconcile = <T extends { id: string }>(
          store: StoreName,
          entityType: EntityType,
          remoteRecords: T[],
        ) => {
          const dirty = dirtyIds.get(entityType) || new Set<string>();
          const remoteById = new Map(remoteRecords.map((record) => [record.id, record]));
          for (const local of ctx.getAll<T>(store)) {
            if (!dirty.has(local.id) && !remoteById.has(local.id)) {
              ctx.delete(store, local.id);
            }
          }
          for (const remote of remoteRecords) {
            if (!dirty.has(remote.id)) ctx.put(store, remote.id, remote);
          }
        };

        reconcile('notebooks', 'notebook', snapshot.notebooks);
        reconcile('notes', 'note', snapshot.notes);
        reconcile('assets', 'asset', snapshot.assets);
        reconcile('schedules', 'schedule', snapshot.schedules);
        const hashes: Partial<Record<EntityType, Record<string, string>>> = {};
        for (const entityType of Object.keys(remoteByType) as EntityType[]) {
          hashes[entityType] = Object.fromEntries(remoteByType[entityType].map((record) => [record.id, hashRecord(record)]));
        }
        ctx.put('metadata', 'githubRemoteRecordHashes', {
          key: 'githubRemoteRecordHashes', value: hashes, updatedAt: new Date().toISOString(),
        });
        ctx.put('metadata', 'githubRemoteCommitSha', {
          key: 'githubRemoteCommitSha',
          value: remoteCommitSha,
          updatedAt: new Date().toISOString(),
        });
        return conflictRecords;
      },
    );
    for (const listener of this.remoteSnapshotListeners) listener();
    return conflicts;
  }

  async getCloudBase(provider: string): Promise<CloudBase | null> {
    return this.engine.runTransaction(['metadata'], 'readonly', (ctx) =>
      ctx.get<{ value?: CloudBase }>('metadata', `cloudBase:${provider}`)?.value ?? null);
  }

  async setCloudBase(provider: string, value: CloudBase): Promise<void> {
    const key = `cloudBase:${provider}`;
    await this.engine.runTransaction(['metadata'], 'readwrite', (ctx) => {
      ctx.put('metadata', key, { key, value, updatedAt: new Date().toISOString() });
    });
  }

  /**
   * Takes over changes from a cloud or a folder, and queues them for GitHub like any other edit. Whatever was edited
   * here since the cloud was compared stays as it is; its id is returned.
   */
  async applyCloudChanges(changes: CloudChange[], conflicts: RecoverableRecordConflict[] = []): Promise<Set<string>> {
    await this.seedGeneration();
    const stores = { notebook: 'notebooks', note: 'notes', asset: 'assets', schedule: 'schedules' } as const;
    const refused = new Set<string>();
    await this.engine.runTransaction(['notebooks', 'notes', 'assets', 'schedules', 'outbox', 'conflicts'], 'readwrite', (ctx) => {
      for (const { entityType, id, was, record } of changes) {
        const here = ctx.get<{ id: string; hash?: string }>(stores[entityType], id);
        const now = !here ? null : entityType === 'asset' ? here.hash : computeSha256(canonicalJsonStringify(here));
        if (now !== was) {
          refused.add(id);
          continue;
        }
        if (record) {
          ctx.put(stores[entityType], id, record);
          this.queueStored(ctx, entityType, record);
        } else {
          ctx.delete(stores[entityType], id);
          const entry = `outbox-del-${id}-${Date.now()}`;
          ctx.put('outbox', entry, {
            id: entry, clientTimestamp: new Date().toISOString(), mutationType: 'delete', entityType, entityId: id,
            payload: null, status: 'pending', retryCount: 0, generation: ++this.currentGeneration,
          } satisfies OutboxEntry);
        }
      }
      for (const conflict of conflicts) ctx.put('conflicts', conflict.id, conflict);
    });
    for (const { entityType, id } of changes) {
      if (!refused.has(id)) this.lockCoordinator.broadcast({ type: 'WORKSPACE_MUTATED', tabId: this.lockCoordinator.tabId, entityType, entityId: id });
    }
    for (const listener of this.remoteSnapshotListeners) listener();
    return refused;
  }

  async listConflicts(): Promise<RecoverableRecordConflict[]> {
    const all = await this.engine.runTransaction(['conflicts'], 'readonly', (ctx) =>
      ctx.getAll<RecoverableRecordConflict>('conflicts'),
    );
    return all
      .filter((conflict) => conflict && typeof conflict.entityId === 'string')
      .sort((a, b) => String(b.detectedAt).localeCompare(String(a.detectedAt)));
  }

  /**
   * Resolves a recovered sync conflict (S10).
   * - keep_local: local version stays (it is already queued); the record is dropped.
   * - keep_remote: the remote version replaces local and is queued so every device converges.
   * - keep_both: notes only; the remote version is saved as a new note next to the local one.
   */
  async resolveConflict(
    conflictId: string,
    choice: 'keep_local' | 'keep_remote' | 'keep_both',
  ): Promise<SaveResult> {
    await this.seedGeneration();
    const timestamp = new Date().toISOString();
    const storeByType: Record<EntityType, StoreName> = {
      notebook: 'notebooks', note: 'notes', asset: 'assets', schedule: 'schedules',
    };
    try {
      const result = await this.engine.runTransaction(
        ['notebooks', 'notes', 'assets', 'schedules', 'outbox', 'conflicts'],
        'readwrite',
        (ctx) => {
          const conflict = ctx.get<RecoverableRecordConflict>('conflicts', conflictId);
          if (!conflict) return { outboxEntryId: null as string | null, entityId: '', entityType: 'note' as EntityType };
          const store = storeByType[conflict.entityType];
          let outboxEntryId: string | null = null;
          let entityId = conflict.entityId;
          const enqueue = (id: string, mutationType: MutationType, payload: unknown) => {
            outboxEntryId = `outbox-resolve-${id}-${Date.now()}`;
            const entry: OutboxEntry = {
              id: outboxEntryId,
              clientTimestamp: timestamp,
              mutationType,
              entityType: conflict.entityType,
              entityId: id,
              payload: payload === null ? null : structuredClone(payload),
              status: 'pending',
              retryCount: 0,
              generation: ++this.currentGeneration,
            };
            ctx.put('outbox', outboxEntryId, entry);
          };

          if (choice === 'keep_remote') {
            for (const entry of ctx.getAll<OutboxEntry>('outbox')) {
              if (entry.entityId === conflict.entityId && entry.status === 'pending') {
                ctx.delete('outbox', entry.id);
              }
            }
            const remote = conflict.remoteVersion as { id: string } | null;
            if (remote) {
              const next = { ...remote, updatedAt: timestamp };
              ctx.put(store, conflict.entityId, next);
              enqueue(conflict.entityId, 'update', next);
            } else {
              ctx.delete(store, conflict.entityId);
              enqueue(conflict.entityId, 'delete', null);
            }
          } else if (choice === 'keep_both' && conflict.entityType === 'note' && conflict.remoteVersion) {
            const remote = conflict.remoteVersion as { id: string; title?: string };
            entityId = `${remote.id}-copy-${Date.now().toString(36)}`;
            const copy = {
              ...remote,
              id: entityId,
              title: `${remote.title || 'Untitled'} (other device)`,
              createdAt: timestamp,
              updatedAt: timestamp,
            };
            ctx.put('notes', entityId, copy);
            enqueue(entityId, 'create', copy);
          }

          ctx.delete('conflicts', conflictId);
          return { outboxEntryId, entityId, entityType: conflict.entityType };
        },
      );

      if (result.entityId) {
        this.lockCoordinator.broadcast({
          type: 'WORKSPACE_MUTATED',
          tabId: this.lockCoordinator.tabId,
          entityType: result.entityType,
          entityId: result.entityId,
        });
        for (const listener of this.remoteSnapshotListeners) listener();
      }
      return { ok: true, committedAt: timestamp, outboxEntryId: result.outboxEntryId };
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      return { ok: false, committedAt: null, outboxEntryId: null, error: error.message };
    }
  }

  /**
   * Generic atomic note saver routing to canvas or kanban/markdown stores.
   */
  async saveNoteAtomic<T extends { id: string; contentType?: string } = NoteRecord>(
    note: T,
    mutationType: MutationType = 'create',
    referencedAssets: Array<{ id: string }> = [],
  ): Promise<SaveResult> {
    const rawNote = note as unknown as Record<string, unknown>;
    if (rawNote.contentType === 'canvas') {
      return this.saveCanvasNoteAtomic(
        note as unknown as Parameters<typeof this.saveCanvasNoteAtomic>[0],
        referencedAssets as unknown as Parameters<typeof this.saveCanvasNoteAtomic>[1],
        mutationType
      );
    }
    return this.saveKanbanNoteAtomic(note, mutationType);
  }

  // ==========================================================================
  // Live Editor Buffer Management (In-Memory Keystrokes / Uncommitted Edits)
  // ==========================================================================

  /**
   * Updates the live in-memory editor buffer.
   * Represents typing/drawing in progress that has NOT yet committed to disk.
   */
  updateEditorBuffer(
    noteId: string,
    payload: unknown,
    contentType: 'canvas' | 'kanban' | 'markdown' | string = 'canvas',
    schemaVersion = 1,
  ): void {
    const validContentType: 'canvas' | 'kanban' | 'markdown' =
      contentType === 'kanban' || contentType === 'markdown' ? contentType : 'canvas';

    const buffer: UnsavedEditorBuffer = {
      noteId,
      contentType: validContentType,
      bufferPayload: structuredClone(payload),
      lastKeystrokeAt: new Date().toISOString(),
      isDirty: true,
      schemaVersion,
    };
    this.memoryEditorBuffers.set(noteId, buffer);

    // Asynchronously stage to editor_buffers store for crash recovery
    this.engine
      .runTransaction(['editor_buffers'], 'readwrite', (ctx) => {
        ctx.put('editor_buffers', noteId, buffer);
      })
      .catch(() => {});
  }

  getEditorBuffer(noteId: string): UnsavedEditorBuffer | null {
    const mem = this.memoryEditorBuffers.get(noteId);
    if (mem) return structuredClone(mem);
    return null;
  }

  async getPersistedEditorBuffer(noteId: string): Promise<UnsavedEditorBuffer | null> {
    return this.engine.runTransaction(['editor_buffers'], 'readonly', (ctx) => {
      return ctx.get<UnsavedEditorBuffer>('editor_buffers', noteId) || null;
    });
  }

  discardEditorBuffer(noteId: string): void {
    this.memoryEditorBuffers.delete(noteId);
    this.engine
      .runTransaction(['editor_buffers'], 'readwrite', (ctx) => {
        ctx.delete('editor_buffers', noteId);
      })
      .catch(() => {});
  }

  // ==========================================================================
  // Export & Import Recovery Bundles
  // ==========================================================================

  /**
   * Generates a complete state recovery bundle.
   * Explicitly distinguishes committed crash-safe state from unsaved editor buffers.
   */
  async exportLocalStateBundle(includeUnsavedBuffers = true): Promise<LocalStateExportBundle> {
    const [notebooks, notes, assets, schedules, outbox, persistedBuffers, conflicts, metadata] =
      await this.engine.runTransaction(
        ['notebooks', 'notes', 'assets', 'schedules', 'outbox', 'editor_buffers', 'conflicts', 'metadata'],
        'readonly',
        (ctx) => {
          return [
            ctx.getAll<NotebookRecord>('notebooks'),
            ctx.getAll<NoteRecord>('notes'),
            ctx.getAll<AssetRecord>('assets'),
            ctx.getAll<ScheduleTaskRecord>('schedules'),
            ctx.getAll<OutboxEntry>('outbox'),
            ctx.getAll<UnsavedEditorBuffer>('editor_buffers'),
            ctx.getAll<Record<string, unknown>>('conflicts'),
            ctx.getAll<Record<string, unknown>>('metadata'),
          ] as const;
        },
      );

    const buffersMap = new Map<string, UnsavedEditorBuffer>();
    if (includeUnsavedBuffers) {
      for (const b of persistedBuffers) {
        buffersMap.set(b.noteId, b);
      }
      for (const [id, b] of this.memoryEditorBuffers) {
        buffersMap.set(id, b);
      }
    }

    const unsavedBuffers = Array.from(buffersMap.values());

    const committedState: CommittedWorkspaceState = {
      notebooks,
      notes,
      assets,
      schedules,
      outbox,
      conflicts,
      metadata,
    };

    const bundleWithoutChecksum = {
      formatVersion: '1.0.0' as const,
      exportedAt: new Date().toISOString(),
      sourceUserId: this.userId,
      storageName: this.storageName,
      committedState,
      unsavedBuffers,
    };

    const canonicalJson = JSON.stringify(bundleWithoutChecksum);
    const checksum = computeSha256(canonicalJson);

    return {
      ...bundleWithoutChecksum,
      checksum,
    };
  }

  /**
   * Imports an export bundle into this workspace repository.
   * Can restore into a completely clean/fresh local repository.
   */
  async importLocalStateBundle(
    bundle: LocalStateExportBundle,
    options: { restoreBuffers?: boolean } = { restoreBuffers: true },
  ): Promise<ImportBundleResult> {
    const { checksum, ...payload } = bundle;
    const computed = computeSha256(JSON.stringify(payload));
    if (!secureTimingSafeEqual(computed, checksum)) {
      throw new Error(`Bundle checksum mismatch! Expected ${checksum}, computed ${computed}`);
    }

    const { committedState, unsavedBuffers } = bundle;

    await this.engine.runTransaction(
      ['notebooks', 'notes', 'assets', 'schedules', 'outbox', 'editor_buffers', 'conflicts', 'metadata'],
      'readwrite',
      (ctx) => {
        for (const nb of committedState.notebooks || []) {
          ctx.put('notebooks', (nb as { id: string }).id, nb);
        }
        for (const note of committedState.notes || []) {
          ctx.put('notes', (note as { id: string }).id, note);
        }
        for (const asset of committedState.assets || []) {
          ctx.put('assets', (asset as { id: string }).id, asset);
        }
        for (const sched of (committedState.schedules || []) as ScheduleTaskRecord[]) {
          ctx.put('schedules', sched.id, sched);
        }
        for (const entry of committedState.outbox || []) {
          ctx.put('outbox', (entry as { id: string }).id, entry);
        }
        for (const conflict of committedState.conflicts || []) {
          const c = conflict as { id?: string; entityId?: string };
          ctx.put('conflicts', c.id || c.entityId || '', conflict);
        }
        for (const meta of committedState.metadata || []) {
          const m = meta as { key?: string; id?: string };
          ctx.put('metadata', m.key || m.id || '', meta);
        }

        if (options.restoreBuffers && unsavedBuffers) {
          for (const buffer of unsavedBuffers) {
            const restoredBuffer: UnsavedEditorBuffer = {
              ...buffer,
              recoveredFromBuffer: true,
            };
            ctx.put('editor_buffers', buffer.noteId, restoredBuffer);
            this.memoryEditorBuffers.set(buffer.noteId, restoredBuffer);
          }
        }
      },
    );

    return {
      importedCounts: {
        notebooks: committedState.notebooks?.length ?? 0,
        notes: committedState.notes?.length ?? 0,
        assets: committedState.assets?.length ?? 0,
        schedules: committedState.schedules?.length ?? 0,
        outbox: committedState.outbox?.length ?? 0,
        buffers: options.restoreBuffers ? (unsavedBuffers?.length ?? 0) : 0,
        conflicts: committedState.conflicts?.length ?? 0,
      },
    };
  }

  /**
   * Resets and clears all storage for this account.
   */
  async clearAll(): Promise<void> {
    await this.engine.clear();
    this.memoryEditorBuffers.clear();
  }
}

/**
 * Backward compatibility alias for LocalWorkspaceRepository
 */
export { PersonalWorkspaceRepository as LocalWorkspaceRepository };
