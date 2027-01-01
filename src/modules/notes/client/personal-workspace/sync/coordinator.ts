/**
 * Production Personal Workspace Client Sync Coordinator
 *
 * Implements client-side synchronization between local IndexedDB and remote GitHub repository.
 * Conforms to Evidence Artifact E4 (Frozen Local-First & GitHub Sync Contracts):
 * - Guarantees offline-first durability: local writes succeed immediately and durably.
 * - Atomic CAS publication: checks expected remote commit SHA before pushing trees.
 * - Race recovery: a stale branch head is pulled and retried; true same-record divergence is archived
 *   against the last verified per-record base without blocking the user.
 * - Outbox lifecycle: acknowledges pending outbox batches upon verified remote commit.
 * - Auto-sync coordination: online/offline window listeners and periodic background sync.
 */

import type {
  SyncStatus,
  SyncSummary,
  NotebookRecord,
  NoteRecord,
  AssetRecord,
  ScheduleTaskRecord,
  OutboxMutation,
  OutboxEntry,
  WorkspaceManifest,
} from '@/src/modules/notes/shared/personal-workspace/contracts';
import {
  assetRecordSchema,
  noteRecordSchema,
  notebookRecordSchema,
  scheduleTaskRecordSchema,
  workspaceManifestSchema,
} from '@/src/modules/notes/shared/personal-workspace/contracts';
import {
  canonicalJsonStringify,
  computeSha256,
  MAX_GITHUB_PUBLISH_BODY_BYTES,
  collectReferencedAssetIds,
  validateAssetRecord,
  validateWorkspaceAssetDependencies,
} from '@/src/modules/notes/shared/personal-workspace/serialization';
import type { PersonalWorkspaceRepository, RecoverableRecordConflict } from '../local/repository';

export interface SyncCoordinatorOptions {
  autoSyncIntervalMs?: number;
  baseUrl?: string;
  fetchFn?: typeof fetch;
  onTrigger?: () => void;
}

export interface SyncResult {
  ok: boolean;
  status: SyncStatus;
  retryable?: boolean;
  newCommitSha?: string;
  conflict?: boolean;
  conflictCount?: number;
  error?: string;
}

export interface RemotePullState {
  notebooks?: NotebookRecord[];
  notes?: NoteRecord[];
  assets?: AssetRecord[];
  schedules?: ScheduleTaskRecord[];
}

export interface RemotePullResponse {
  ok?: boolean;
  repoFullName?: string;
  commitSha?: string | null;
  manifest?: WorkspaceManifest | null;
  remoteCommitSha?: string;
  currentRemoteCommitSha?: string;
  state?: RemotePullState;
  notes?: NoteRecord[];
  notebooks?: NotebookRecord[];
  assets?: AssetRecord[];
  schedules?: ScheduleTaskRecord[];
  error?: string;
}

export interface RemoteStatusResponse {
  ok?: boolean;
  connected?: boolean;
  repoFullName?: string;
  defaultBranch?: string;
  lastCommitSha?: string;
  headSha?: string;
  error?: string;
}

export interface RemotePublishResponse {
  ok?: boolean;
  newCommitSha?: string;
  conflict?: boolean;
  currentRemoteCommitSha?: string;
  error?: string;
  /** How many publishes an hour this person's plan allows. */
  perHour?: number;
}

export interface IWorkspaceSyncRepository {
  userId?: string;
  /** Non-null when local persistence is broken; syncing would publish an incomplete state. */
  getPersistenceError?(): Error | null;
  storageName?: string;
  getPendingOutbox?(): Promise<OutboxEntry[]>;
  getPendingOutboxMutations?(): Promise<OutboxEntry[]>;
  acknowledgeOutboxBatch?(batchEntryIds: string[]): Promise<void>;
  acknowledgePublishedBatch(batchEntryIds: string[], remoteCommitSha: string): Promise<void>;
  acknowledgeOutboxUpTo?(generation: number): Promise<void>;
  getRemoteBaseCommitSha(): Promise<string | null>;
  applyRemoteSnapshot(
    snapshot: Required<RemotePullState>,
    remoteCommitSha: string | null,
    repoFullName?: string,
  ): Promise<RecoverableRecordConflict[]>;
  getSyncSnapshot(): Promise<{
    notebooks: NotebookRecord[];
    notes: NoteRecord[];
    assets: AssetRecord[];
    schedules: ScheduleTaskRecord[];
    outbox: OutboxEntry[];
  }>;
  getAllNotebooks<T = NotebookRecord>(): Promise<T[]>;
  getAllNotes<T = NoteRecord>(): Promise<T[]>;
  getAllAssets<T = AssetRecord>(): Promise<T[]>;
  saveCanvasNoteAtomic?<TNote extends { id: string } = NoteRecord, TAsset extends { id: string } = AssetRecord>(
    note: TNote,
    referencedAssets?: TAsset[],
    mutationType?: 'create' | 'update' | 'delete',
  ): Promise<{ ok: boolean }>;
  saveKanbanNoteAtomic?<T extends { id: string } = NoteRecord>(
    note: T,
    mutationType?: 'create' | 'update' | 'delete',
  ): Promise<{ ok: boolean }>;
  saveNoteAtomic?<T extends { id: string; contentType?: string } = NoteRecord>(
    note: T,
    mutationType?: 'create' | 'update' | 'delete',
    referencedAssets?: Array<{ id: string }>,
  ): Promise<{ ok: boolean }>;
  getDatabase?(): {
    runTransaction<T>(
      storeNames: readonly any[],
      mode: 'readonly' | 'readwrite',
      callback: (ctx: {
        get<V>(store: string, key: string): V | undefined;
        getAll<V>(store: string): V[];
        put(store: string, key: string, value: unknown): void;
        delete(store: string, key: string): void;
      }) => Promise<T> | T,
    ): Promise<T>;
  };
}

class ReconnectRequiredError extends Error {}
class NonRetryableSyncError extends Error {}

export class SyncCoordinator {
  public status: SyncStatus = 'idle';
  public lastSyncedAt: string | null = null;
  public lastRemoteCommitSha: string | null = null;
  private lastPulledSnapshot: Required<RemotePullState> | null = null;
  private lastPulledHasManifest = true;
  /** Head commit whose snapshot this session applied locally; enables the 304 pull path. */
  private appliedSnapshotSha: string | null = null;
  public isSyncing = false;
  public conflictCount = 0;
  public errorMessage?: string;

  private readonly repo: IWorkspaceSyncRepository;
  private readonly autoSyncIntervalMs: number;
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;

  private subscribers = new Set<(summary: SyncSummary) => void>();
  private autoSyncTimer: ReturnType<typeof setInterval> | null = null;
  private onlineHandler: (() => void) | null = null;
  private offlineHandler: (() => void) | null = null;
  private visibilityHandler: (() => void) | null = null;
  private focusHandler: (() => void) | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryAttempt = 0;
  /** What the focus, online, visibility and timer triggers do. `run.ts` gives its paced round. */
  private readonly onTrigger: () => void;
  /** When this page published in the last hour, and how often this plan may. */
  private published: number[] = [];
  private perHour = 20;
  /** Not before this moment: the service asked to wait. */
  waitUntil = 0;

  private activeSyncPromise: Promise<SyncResult> | null = null;
  private queuedSyncPromise: Promise<SyncResult> | null = null;

  constructor(
    repo: PersonalWorkspaceRepository | IWorkspaceSyncRepository,
    options: SyncCoordinatorOptions = {},
  ) {
    this.repo = repo as IWorkspaceSyncRepository;
    this.autoSyncIntervalMs = options.autoSyncIntervalMs ?? 30000;
    this.baseUrl = options.baseUrl ?? '';
    this.fetchFn = options.fetchFn ?? ((...args) => globalThis.fetch(...args));
    this.onTrigger = options.onTrigger ?? (() => void this.syncNow());
  }

  /** The time to leave between two rounds, so that an hour of writing never uses up what the plan allows. */
  gap(least: number): number {
    const now = Date.now();
    this.published = this.published.filter((at) => now - at < 3_600_000);
    const used = this.published.length / Math.max(1, this.perHour);
    return Math.max(least, (3_600_000 / Math.max(1, this.perHour)) * (used < 0.3 ? 0 : used < 0.6 ? 1 : 2));
  }

  /**
   * Retrieves pending outbox mutations from repository.
   */
  private async getPendingMutations(): Promise<OutboxMutation[]> {
    if (typeof this.repo.getPendingOutboxMutations === 'function') {
      return (await this.repo.getPendingOutboxMutations()) as OutboxMutation[];
    }
    if (typeof this.repo.getPendingOutbox === 'function') {
      return (await this.repo.getPendingOutbox()) as OutboxMutation[];
    }
    return [];
  }

  /**
   * S5: publish only records named by the outbox (the server keeps everything else from the
   * previous manifest). A first publish, or one without a known remote manifest, sends everything.
   * Assets already on the remote (by content hash) are never re-sent.
   */
  private buildPublishDelta(
    snapshot: Awaited<ReturnType<SyncCoordinator['getLocalSnapshot']>>,
    mutations: OutboxMutation[],
    fullPublish: boolean,
  ) {
    const remoteAssetHashes = new Set((this.lastPulledSnapshot?.assets ?? []).map((asset) => asset.hash));
    const full = fullPublish || !this.lastPulledSnapshot;
    const changed = { notebook: new Set<string>(), note: new Set<string>(), asset: new Set<string>(), schedule: new Set<string>() };
    let scheduleTouched = false;
    for (const mutation of mutations) {
      if (mutation.entityType === 'schedule') scheduleTouched = true;
      if (mutation.mutationType !== 'delete') changed[mutation.entityType]?.add(mutation.entityId);
    }
    const notebooks = full ? snapshot.notebooks : snapshot.notebooks.filter((nb) => changed.notebook.has(nb.id));
    const notes = full ? snapshot.notes : snapshot.notes.filter((note) => changed.note.has(note.id));
    // Schedules are stored in one file, so any schedule change re-sends the whole list.
    const schedules = full || scheduleTouched ? snapshot.schedules : [];
    const neededAssetIds = new Set(changed.asset);
    for (const note of notes) for (const ref of collectReferencedAssetIds(note)) neededAssetIds.add(ref);
    const assets = snapshot.assets.filter(
      (asset) =>
        (full || neededAssetIds.has(asset.id) || neededAssetIds.has(asset.hash)) &&
        !remoteAssetHashes.has(asset.hash),
    );
    return { notebooks, notes, schedules, assets };
  }

  /** S6: each asset goes up in its own request, so publish bodies stay small. */
  private async uploadAssets(assets: AssetRecord[]) {
    const refs: Array<{ id: string; hash: string; mimeType: AssetRecord['mimeType']; gitSha: string }> = [];
    for (const asset of assets) {
      const res = await this.fetchFn(`${this.baseUrl}/api/personal-workspace/github/assets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ asset }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; gitSha?: string; error?: string } | null;
      if (!res.ok || !data?.ok || !data.gitSha) {
        if (res.status === 400) throw new NonRetryableSyncError(data?.error || 'An image could not be uploaded.');
        throw new Error(data?.error || `Asset upload failed (${res.status})`);
      }
      refs.push({ id: asset.id, hash: asset.hash, mimeType: asset.mimeType, gitSha: data.gitSha });
    }
    return refs;
  }

  private async getLocalSnapshot() {
    return this.repo.getSyncSnapshot();
  }

  private outboxMatchesPulledSnapshot(snapshot: Awaited<ReturnType<SyncCoordinator['getLocalSnapshot']>>): boolean {
    if (!this.lastPulledSnapshot || !this.lastRemoteCommitSha || snapshot.outbox.length === 0) return false;
    const localByType = {
      notebook: new Map(snapshot.notebooks.map((record) => [record.id, record])),
      note: new Map(snapshot.notes.map((record) => [record.id, record])),
      asset: new Map(snapshot.assets.map((record) => [record.id, record])),
      schedule: new Map(snapshot.schedules.map((record) => [record.id, record])),
    };
    const remoteByType = {
      notebook: new Map(this.lastPulledSnapshot.notebooks.map((record) => [record.id, record])),
      note: new Map(this.lastPulledSnapshot.notes.map((record) => [record.id, record])),
      asset: new Map(this.lastPulledSnapshot.assets.map((record) => [record.id, record])),
      schedule: new Map(this.lastPulledSnapshot.schedules.map((record) => [record.id, record])),
    };
    return snapshot.outbox.every((mutation) => {
      const local = localByType[mutation.entityType].get(mutation.entityId);
      const remote = remoteByType[mutation.entityType].get(mutation.entityId);
      if (mutation.mutationType === 'delete') return !local && !remote;
      if (!local || !remote) return false;
      if (mutation.entityType === 'asset') {
        const localAsset = local as AssetRecord;
        const remoteAsset = remote as AssetRecord;
        return localAsset.hash === remoteAsset.hash && localAsset.mimeType === remoteAsset.mimeType;
      }
      return canonicalJsonStringify(local) === canonicalJsonStringify(remote);
    });
  }

  private verifyRemotePullData(data: RemotePullResponse): {
    snapshot: Required<RemotePullState>;
    commitSha: string | null;
    repoFullName?: string;
    hasManifest: boolean;
  } {
    const notebooks = data.notebooks;
    const notes = data.notes;
    const assets = data.assets;
    const schedules = data.schedules ?? [];
    if (
      data.ok !== true ||
      (data.commitSha !== null && typeof data.commitSha !== 'string') ||
      !Array.isArray(notebooks) ||
      !Array.isArray(notes) ||
      !Array.isArray(assets) ||
      !Array.isArray(schedules)
    ) {
      throw new Error('Remote pull returned an incomplete workspace snapshot');
    }

    const manifest = data.manifest;
    const parsedNotes = noteRecordSchema.array().safeParse(notes);
    const parsedAssets = assetRecordSchema.array().safeParse(assets);
    if (!parsedNotes.success || !parsedAssets.success) {
      throw new Error('Remote workspace contains an invalid note or asset record');
    }
    validateWorkspaceAssetDependencies(parsedNotes.data, parsedAssets.data);
    if (manifest) {
      const parsedManifest = workspaceManifestSchema.safeParse(manifest);
      if (
        data.commitSha === null ||
        !parsedManifest.success
      ) {
        throw new Error('Remote workspace manifest is invalid');
      }
      const verifiedManifest = parsedManifest.data;
      const parsedNotebooks = notebookRecordSchema.array().safeParse(notebooks);
      const parsedSchedules = scheduleTaskRecordSchema.array().safeParse(schedules);
      if (!parsedNotebooks.success || !parsedSchedules.success) {
        throw new Error('Remote workspace contains an invalid record');
      }
      if (
        verifiedManifest.notebooks.length !== notebooks.length ||
        verifiedManifest.notes.length !== notes.length ||
        verifiedManifest.assets.length !== assets.length ||
        (verifiedManifest.schedules?.length ?? 0) !== (schedules.length ? 1 : 0)
      ) {
        throw new Error('Remote workspace manifest does not match its records');
      }
      const hashesMatch = <T extends { id: string }>(
        records: T[],
        entries: Array<{ id: string; hash: string }>,
      ) => {
        const hashById = new Map(entries.map((entry) => [entry.id, entry.hash]));
        return records.every((record) => hashById.get(record.id) === computeSha256(canonicalJsonStringify(record)));
      };
      if (
        !hashesMatch(parsedNotebooks.data, verifiedManifest.notebooks) ||
        !hashesMatch(parsedNotes.data, verifiedManifest.notes)
      ) {
        throw new Error('Remote workspace record hashes do not match its manifest');
      }
      const assetsById = new Map(verifiedManifest.assets.map((entry) => [entry.id, entry]));
      for (const asset of parsedAssets.data) {
        validateAssetRecord(asset, { isChunked: true });
        if (assetsById.get(asset.id)?.sha256 !== asset.hash) {
          throw new Error('Remote asset hash does not match its manifest');
        }
      }
      if (schedules.length) {
        const taskEntry = verifiedManifest.schedules?.[0];
        if (
          verifiedManifest.schedules?.length !== 1 ||
          taskEntry?.id !== 'tasks' ||
          taskEntry.hash !== computeSha256(canonicalJsonStringify(schedules))
        ) {
          throw new Error('Remote schedule hash does not match its manifest');
        }
      }
    } else if (
      (data.commitSha === null && (notebooks.length || notes.length || assets.length || schedules.length)) ||
      (data.commitSha !== null && (notebooks.length || notes.length || assets.length || schedules.length))
    ) {
      throw new Error('Remote workspace records have no verifiable manifest');
    }
    return {
      snapshot: { notebooks, notes, assets, schedules },
      commitSha: data.commitSha ?? null,
      repoFullName: data.repoFullName,
      hasManifest: Boolean(manifest),
    };
  }

  private async applyVerifiedRemoteSnapshot(verified: ReturnType<SyncCoordinator['verifyRemotePullData']>): Promise<string | null> {
    this.lastPulledHasManifest = verified.hasManifest;
    const local = await this.getLocalSnapshot();
    const hasCleanRecords = (
      entityType: OutboxMutation['entityType'],
      records: Array<{ id: string }>,
    ) => {
      const dirtyIds = new Set(local.outbox
        .filter((mutation) => mutation.entityType === entityType)
        .map((mutation) => mutation.entityId));
      return records.some((record) => !dirtyIds.has(record.id));
    };
    const localHasCleanRecords =
      hasCleanRecords('notebook', local.notebooks) ||
      hasCleanRecords('note', local.notes) ||
      hasCleanRecords('asset', local.assets) ||
      hasCleanRecords('schedule', local.schedules);

    if (!verified.hasManifest && localHasCleanRecords) {
      // Uninitialized remote repository (e.g. newly created repo with only README.md or 0 commits):
      // Preserve clean local records so they can be published in the initial manifest commit.
      this.lastPulledSnapshot = verified.snapshot;
      this.lastRemoteCommitSha = verified.commitSha;
      return this.lastRemoteCommitSha;
    }

    await this.repo.applyRemoteSnapshot(verified.snapshot, verified.commitSha, verified.repoFullName);
    this.lastPulledSnapshot = verified.snapshot;
    this.lastRemoteCommitSha = verified.commitSha;
    this.appliedSnapshotSha = verified.commitSha;
    return this.lastRemoteCommitSha;
  }

  private async pullAndApplyRemoteSnapshot(): Promise<string | null> {
    // S4: when this session already applied the snapshot at the current head, ask the server
    // to answer 304 if the branch has not moved, instead of downloading the whole repository.
    const since =
      this.lastPulledSnapshot && this.appliedSnapshotSha && this.appliedSnapshotSha === this.lastRemoteCommitSha
        ? this.appliedSnapshotSha
        : null;
    const pullUrl = `${this.baseUrl}/api/personal-workspace/github/pull${since ? `?since=${encodeURIComponent(since)}` : ''}`;
    const response = await this.fetchFn(pullUrl, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    if (response.status === 401 || response.status === 403) {
      throw new ReconnectRequiredError('GitHub authorization expired or was revoked');
    }
    if (!response.ok) throw new Error(`Remote pull returned HTTP ${response.status}`);
    const body = (await response.json()) as RemotePullResponse & { unchanged?: boolean; commitSha?: string | null };
    if (since && body.unchanged === true && body.commitSha === since) {
      return this.lastRemoteCommitSha;
    }
    const verified = this.verifyRemotePullData(body);
    return this.applyVerifiedRemoteSnapshot(verified);
  }

  /**
   * Subscribes a listener to sync state updates.
   * Immediately delivers current summary to new listener.
   */
  subscribe(listener: (summary: SyncSummary) => void): () => void {
    this.subscribers.add(listener);
    try {
      listener(this.getCurrentSummary());
    } catch {}
    return () => {
      this.subscribers.delete(listener);
    };
  }

  /**
   * Returns current synchronous snapshot of sync state.
   */
  getCurrentSummary(): SyncSummary {
    return {
      status: this.status,
      pendingMutations: 0,
      lastSyncedAt: this.lastSyncedAt,
      conflictCount: this.conflictCount,
      errorMessage: this.errorMessage,
    };
  }

  /**
   * Returns authoritative sync summary including pending outbox depth.
   */
  async getSummary(): Promise<SyncSummary> {
    let pendingMutations = 0;
    try {
      const mutations = await this.getPendingMutations();
      pendingMutations = mutations.length;
    } catch {}

    return {
      status: this.status,
      pendingMutations,
      lastSyncedAt: this.lastSyncedAt,
      conflictCount: this.conflictCount,
      errorMessage: this.errorMessage,
    };
  }

  /**
   * Broadcasts sync state update to all registered listeners.
   */
  private async broadcastUpdate(): Promise<void> {
    const summary = await this.getSummary();
    for (const listener of this.subscribers) {
      try {
        listener(summary);
      } catch {}
    }
  }

  /**
   * Synchronizes local workspace mutations with remote GitHub repository.
   * Handles CAS concurrency, conflict branching, and atomic outbox acknowledgement.
   */
  async syncNow(): Promise<SyncResult> {
    // 1. Check if already syncing: queue or await current
    if (this.isSyncing && this.activeSyncPromise) {
      if (!this.queuedSyncPromise) {
        this.queuedSyncPromise = this.activeSyncPromise.then(() => {
          this.queuedSyncPromise = null;
          return this.syncNow();
        });
      }
      return this.queuedSyncPromise;
    }

    this.isSyncing = true;
    this.activeSyncPromise = this.executeSync();
    try {
      const result = await this.activeSyncPromise;
      if (result.ok) {
        this.retryAttempt = 0;
        if (this.retryTimer) clearTimeout(this.retryTimer);
        this.retryTimer = null;
      } else if (result.status === 'error') {
        if (result.retryable !== false) this.scheduleRetry();
      }
      return result;
    } finally {
      this.isSyncing = false;
      this.activeSyncPromise = null;
    }
  }

  /**
   * Capped exponential backoff with full jitter (S7). It never gives up: after an outage the
   * queued edits must still sync without a reload. Online/focus events reset the attempt count.
   */
  private scheduleRetry(): void {
    if (this.retryTimer) return;
    const ceiling = Math.min(1000 * 2 ** Math.min(this.retryAttempt, 6), 60000);
    const delay = Math.max(500, Math.floor(Math.random() * ceiling), this.waitUntil - Date.now());
    this.retryAttempt += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (typeof navigator === 'undefined' || navigator.onLine) void this.syncNow();
    }, delay);
  }

  private async executeSync(casRetry = 0, alreadyPulled = false): Promise<SyncResult> {
    const persistenceError = this.repo.getPersistenceError?.() ?? null;
    if (persistenceError) {
      this.status = 'error';
      this.errorMessage = `Local save failed: ${persistenceError.message} Export a backup before reloading.`;
      await this.broadcastUpdate();
      return { ok: false, status: this.status, error: this.errorMessage };
    }

    try {
      // 2. Check connection status via GET /api/personal-workspace/github/status
      const statusUrl = `${this.baseUrl}/api/personal-workspace/github/status`;
      let statusRes: Response;
      try {
        statusRes = await this.fetchFn(statusUrl, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
        });
      } catch (networkErr) {
        const isBrowserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        this.status = isBrowserOffline ? 'offline' : 'error';
        this.errorMessage =
          networkErr instanceof Error ? networkErr.message : 'Network failure during status check';
        await this.broadcastUpdate();
        return { ok: false, status: this.status, error: this.errorMessage };
      }

      if (statusRes.status === 401 || statusRes.status === 403) {
        this.status = 'reconnect_required';
        this.errorMessage = 'GitHub authentication expired or revoked';
        await this.broadcastUpdate();
        return { ok: false, status: this.status, error: 'Not connected' };
      }

      if (!statusRes.ok) {
        this.status = 'error';
        this.errorMessage =
          statusRes.status === 503
            ? 'GitHub is temporarily unavailable. Changes are saved locally and will sync automatically.'
            : `Status check returned HTTP ${statusRes.status}`;
        await this.broadcastUpdate();
        return { ok: false, status: this.status, error: 'Not connected' };
      }

      const statusData = (await statusRes.json()) as RemoteStatusResponse;
      if (!statusData.connected || statusData.ok === false) {
        this.status = 'reconnect_required';
        this.errorMessage = statusData.error || 'Repository is not connected';
        await this.broadcastUpdate();
        return { ok: false, status: this.status, error: 'Not connected' };
      }

      this.status = 'syncing';
      this.errorMessage = undefined;
      await this.broadcastUpdate();

      if (this.lastRemoteCommitSha === null) {
        this.lastRemoteCommitSha = await this.repo.getRemoteBaseCommitSha();
      }

      // Pull every cycle, including empty-outbox cycles, so remote-only changes appear without
      // reload. A stale-head retry has just pulled, so it does not pull twice (S8).
      if (!alreadyPulled) await this.pullAndApplyRemoteSnapshot();
      const snapshot = await this.getLocalSnapshot();
      const mutations = snapshot.outbox;

      if (this.outboxMatchesPulledSnapshot(snapshot)) {
        await this.repo.acknowledgePublishedBatch(mutations.map((mutation) => mutation.id), this.lastRemoteCommitSha!);
        this.lastSyncedAt = new Date().toISOString();
        this.status = 'synced';
        this.errorMessage = undefined;
        await this.broadcastUpdate();
        return { ok: true, status: 'synced', newCommitSha: this.lastRemoteCommitSha! };
      }

      const localHasRecords =
        snapshot.notebooks.length > 0 ||
        snapshot.notes.length > 0 ||
        snapshot.assets.length > 0 ||
        snapshot.schedules.length > 0;
      const needsInitialPublish = !this.lastPulledHasManifest && localHasRecords;

      if (mutations.length === 0 && !needsInitialPublish) {
        this.lastSyncedAt = new Date().toISOString();
        this.status = 'synced';
        this.errorMessage = undefined;
        await this.broadcastUpdate();
        return { ok: true, status: 'synced', newCommitSha: this.lastRemoteCommitSha ?? undefined };
      }

      const publishUrl = `${this.baseUrl}/api/personal-workspace/github/publish`;
      const delta = this.buildPublishDelta(snapshot, mutations, needsInitialPublish);
      const assetRefs = await this.uploadAssets(delta.assets);
      const publishPayload = {
        expectedRemoteCommitSha: this.lastRemoteCommitSha,
        mutations,
        assetRefs,
        state: {
          notebooks: delta.notebooks,
          notes: delta.notes,
          assets: [],
          schedules: delta.schedules,
        },
      };
      const publishBody = JSON.stringify(publishPayload);
      const publishBytes = new TextEncoder().encode(publishBody).byteLength;
      if (publishBytes > MAX_GITHUB_PUBLISH_BODY_BYTES) {
        throw new NonRetryableSyncError(
          `Workspace publish is ${publishBytes} bytes; the safe request limit is ${MAX_GITHUB_PUBLISH_BODY_BYTES} bytes. Local edits remain saved. Export a recovery backup or reduce asset sizes before syncing.`,
        );
      }

      let publishRes: Response;
      try {
        publishRes = await this.fetchFn(publishUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: publishBody,
        });
      } catch (pubErr) {
        this.status = 'error';
        this.errorMessage =
          pubErr instanceof Error ? pubErr.message : 'Network failure during publish';
        await this.broadcastUpdate();
        return { ok: false, status: this.status, error: this.errorMessage };
      }

      let publishData: RemotePublishResponse | null = null;
      try {
        publishData = (await publishRes.json()) as RemotePublishResponse;
      } catch {
        publishData = null;
      }

      // 6. If server returns { ok: true, newCommitSha }
      if (publishRes.ok && publishData?.ok && publishData.newCommitSha) {
        const batchEntryIds = mutations.map((m) => m.id);
        this.published.push(Date.now());
        if (publishData.perHour) this.perHour = publishData.perHour;

        await this.repo.acknowledgePublishedBatch(batchEntryIds, publishData.newCommitSha);

        this.lastPulledHasManifest = true;
        this.lastRemoteCommitSha = publishData.newCommitSha;
        this.lastSyncedAt = new Date().toISOString();
        this.status = 'synced';
        this.errorMessage = undefined;
        await this.broadcastUpdate();
        return { ok: true, status: 'synced', newCommitSha: publishData.newCommitSha };
      }

      // 7. A stale-head response triggers pull/rebase/retry; it is not a user-facing merge conflict.
      const isConflict =
        publishRes.status === 422 || publishRes.status === 409 || publishData?.conflict === true;

      if (isConflict) {
        return await this.handleCasConflict(casRetry);
      }

      if (publishRes.status === 401 || publishRes.status === 403) {
        this.status = 'reconnect_required';
        this.errorMessage = 'GitHub authentication expired or was revoked';
        await this.broadcastUpdate();
        return { ok: false, status: this.status, error: this.errorMessage };
      }

      if (publishRes.status === 429) {
        const asked = Number(publishRes.headers?.get?.('retry-after'));
        this.waitUntil = Date.now() + (asked > 0 ? asked * 1000 : 300_000);
      }

      // Other failure response
      this.status = 'error';
      this.errorMessage =
        publishData?.error || `Remote publish failed with HTTP ${publishRes.status}`;
      await this.broadcastUpdate();
      return { ok: false, status: this.status, error: this.errorMessage };
    } catch (unexpectedError) {
      if (unexpectedError instanceof ReconnectRequiredError) {
        this.status = 'reconnect_required';
        this.errorMessage = unexpectedError.message;
        await this.broadcastUpdate();
        return { ok: false, status: this.status, error: this.errorMessage };
      }
      if (unexpectedError instanceof NonRetryableSyncError) {
        this.status = 'error';
        this.errorMessage = unexpectedError.message;
        await this.broadcastUpdate();
        return { ok: false, status: 'error', error: this.errorMessage, retryable: false };
      }
      this.status = 'error';
      this.errorMessage =
        unexpectedError instanceof Error ? unexpectedError.message : String(unexpectedError);
      await this.broadcastUpdate();
      return { ok: false, status: this.status, error: this.errorMessage };
    }
  }

  /** A branch-head race is retried automatically and never presented as a merge conflict. */
  private async handleCasConflict(attempt: number): Promise<SyncResult> {
    if (attempt >= 3) {
      this.status = 'error';
      this.errorMessage = 'Remote changes kept arriving; local edits remain queued for retry';
      await this.broadcastUpdate();
      return { ok: false, status: 'error', error: this.errorMessage };
    }
    try {
      // Jittered pause so racing writers (other devices) do not collide again immediately.
      await new Promise((resolve) => setTimeout(resolve, 250 + Math.floor(Math.random() * 750)));
      await this.pullAndApplyRemoteSnapshot();
      return await this.executeSync(attempt + 1, true);
    } catch (error) {
      this.status = error instanceof ReconnectRequiredError ? 'reconnect_required' : 'error';
      this.errorMessage = error instanceof Error ? error.message : String(error);
      await this.broadcastUpdate();
      return { ok: false, status: this.status, error: this.errorMessage };
    }
  }
  /**
   * Starts periodic background synchronization and listens to online/offline network changes.
   */
  startAutoSync(): void {
    if (this.autoSyncTimer !== null) return;

    if (typeof window !== 'undefined') {
      this.onlineHandler = () => {
        if (this.retryTimer) clearTimeout(this.retryTimer);
        this.retryTimer = null;
        this.retryAttempt = 0;
        if (this.status === 'offline') {
          this.status = 'idle';
          void this.broadcastUpdate();
        }
        this.onTrigger();
      };

      this.offlineHandler = () => {
        this.status = 'offline';
        void this.broadcastUpdate();
      };

      window.addEventListener('online', this.onlineHandler);
      window.addEventListener('offline', this.offlineHandler);

      this.visibilityHandler = () => {
        if (document.visibilityState === 'visible') this.onTrigger();
      };
      this.focusHandler = () => {
        this.retryAttempt = 0;
        this.onTrigger();
      };
      document.addEventListener('visibilitychange', this.visibilityHandler);
      window.addEventListener('focus', this.focusHandler);
    }

    this.autoSyncTimer = setInterval(() => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return;
      }
      // Paused while hidden; becoming visible triggers a sync through the visibility handler.
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      this.onTrigger();
    }, this.autoSyncIntervalMs);
  }

  /**
   * Stops background synchronization and cleans up browser listeners.
   */
  stopAutoSync(): void {
    if (this.autoSyncTimer !== null) {
      clearInterval(this.autoSyncTimer);
      this.autoSyncTimer = null;
    }
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }

    if (typeof window !== 'undefined') {
      if (this.onlineHandler) {
        window.removeEventListener('online', this.onlineHandler);
        this.onlineHandler = null;
      }
      if (this.offlineHandler) {
        window.removeEventListener('offline', this.offlineHandler);
        this.offlineHandler = null;
      }
      if (this.focusHandler) {
        window.removeEventListener('focus', this.focusHandler);
        this.focusHandler = null;
      }
      if (this.visibilityHandler) {
        document.removeEventListener('visibilitychange', this.visibilityHandler);
        this.visibilityHandler = null;
      }
    }
  }

  /**
   * Disposes coordinator and all active timers and subscriptions.
   */
  dispose(): void {
    this.stopAutoSync();
    this.subscribers.clear();
  }
}
