import type { NotesStateEntity } from '../models/notes.models';
import { LocalWorkspace } from '@/src/modules/notes/client/personal-workspace/local/facade';
import { DEFAULT_BOARD_COLUMNS, toKanbanNoteData } from '../adapters/kanban.adapter';
import { canvasRepository } from './canvas.repository';
import type { NotebookRecord } from '@/src/modules/notes/shared/personal-workspace/contracts';
import { canonicalJsonStringify, collectReferencedAssetIds, computeSha256 } from '@/src/modules/notes/shared/personal-workspace/serialization';

const EMPTY_NOTES_STATE: NotesStateEntity = {
  notebooks: [],
  notes: [],
  selectedNotebookId: null,
  selectedNoteId: null,
  notebookSort: 'manual',
  noteSort: 'manual',
  filter: 'all',
};

/** Whose notes they are while nobody is logged in. */
const NOBODY = 'local-user';
const BROUGHT_OVER = 'broughtOver';
const LEGACY_NOTES_CACHE_PREFIX = 'sidequest_notes_state_v1:';
const memoryNotesStateByUser = new Map<string, NotesStateEntity>();

export interface NotesSaveResult {
  ok: boolean;
  localSaved: boolean;
  data: NotesStateEntity;
  error?: string;
}

function isNotebookUnchanged(
  existing: Record<string, unknown>,
  incoming: NotesStateEntity['notebooks'][number],
): boolean {
  return (
    existing.title === incoming.title &&
    (existing.description ?? '') === (incoming.description ?? '') &&
    existing.color === incoming.color &&
    existing.icon === incoming.icon &&
    (existing.examOn ?? '') === (incoming.examOn ?? '') &&
    (existing.parentId ?? '') === (incoming.parentId ?? '') &&
    Boolean(existing.away) === Boolean(incoming.away) &&
    Boolean(existing.favorite) === Boolean(incoming.favorite) &&
    Boolean(existing.archived) === Boolean(incoming.archived) &&
    Boolean(existing.collapsed) === Boolean(incoming.collapsed) &&
    (existing.order ?? 0) === (incoming.order ?? 0) &&
    canonicalJsonStringify(existing.noteStyle ?? null) === canonicalJsonStringify(incoming.noteStyle ?? null)
  );
}

function isNoteMetadataUnchanged(
  existing: Record<string, unknown>,
  incoming: NotesStateEntity['notes'][number],
): boolean {
  return (
    existing.title === incoming.title &&
    existing.notebookId === incoming.notebookId &&
    (existing.order ?? 0) === (incoming.order ?? 0) &&
    Boolean(existing.favorite) === Boolean(incoming.favorite) &&
    Boolean(existing.archived) === Boolean(incoming.archived) &&
    Boolean(existing.away) === Boolean(incoming.away) &&
    canonicalJsonStringify(existing.tags || []) === canonicalJsonStringify(incoming.tags || [])
  );
}

function resolveMonotonicUpdatedAt(existingUpdatedAt?: string, incomingUpdatedAt?: string): string {
  const now = new Date().toISOString();
  if (!existingUpdatedAt) return incomingUpdatedAt || now;
  if (!incomingUpdatedAt) return now;
  // Never allow a stale legacy timestamp to move updatedAt backwards in time
  return incomingUpdatedAt > existingUpdatedAt ? incomingUpdatedAt : now;
}

function mergeByUpdatedAt<T extends { id: string; updatedAt?: string }>(local: T[], remote: T[]): T[] {
  const byId = new Map(local.map((item) => [item.id, item]));
  for (const item of remote ?? []) {
    const existing = byId.get(item.id);
    if (!existing || (item.updatedAt && existing.updatedAt && item.updatedAt > existing.updatedAt)) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values());
}

export function mergeLegacySnapshot(local: NotesStateEntity, remote: NotesStateEntity): NotesStateEntity {
  return {
    ...local,
    notebooks: mergeByUpdatedAt(local.notebooks, remote?.notebooks ?? []),
    notes: mergeByUpdatedAt(local.notes, remote?.notes ?? []),
  };
}

function isNotesState(value: unknown): value is NotesStateEntity {
  return Boolean(
    value && typeof value === 'object' &&
      Array.isArray((value as NotesStateEntity).notebooks) &&
      Array.isArray((value as NotesStateEntity).notes),
  );
}

function readLegacyNotesCache(userId?: string | null): NotesStateEntity | null {
  try {
    const raw = localStorage.getItem(`${LEGACY_NOTES_CACHE_PREFIX}${userId || 'anon'}`);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return isNotesState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Read-only legacy MongoDB snapshot, used only for the one-time import. */
async function fetchLegacyServerState(): Promise<NotesStateEntity | null> {
  try {
    const response = await fetch('/api/workspace/notes');
    if (!response.ok) return null;
    const body: unknown = await response.json();
    return isNotesState(body) ? body : null;
  } catch {
    return null;
  }
}

/** Removes the retired localStorage notes cache (U19). IndexedDB is the only local store. */
function dropLegacyNotesCache(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(LEGACY_NOTES_CACHE_PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // Storage unavailable: nothing to clean up.
  }
}

export class NotesRepository {
  /**
   * Notes written on this device before anybody logged in, that nobody has taken into an account yet.
   * One this person already has under the same id is theirs: `rescueAnonymousDrawing` looks after those.
   */
  async notesFromBefore(userId: string) {
    const from = LocalWorkspace.getLocalWorkspace(NOBODY).getRepository();
    const own = LocalWorkspace.getLocalWorkspace(userId).getRepository();
    await Promise.all([from.initialize(), own.initialize()]);
    const [stored, mine, brought] = await Promise.all([
      from.getSyncSnapshot(),
      own.getSyncSnapshot(),
      from.getDatabase().runTransaction(['metadata'], 'readonly', (ctx) => ctx.get<{ ids?: string[] }>('metadata', BROUGHT_OVER)?.ids ?? []),
    ]);
    const skip = new Set([...brought, ...mine.notes.map((note) => note.id)]);
    return { stored, brought, notes: stored.notes.filter((note) => !note.archived && !skip.has(note.id)) };
  }

  /** Copies those notes into this person's own. The originals stay where they are. */
  async bringOver(userId: string): Promise<void> {
    const { stored, brought, notes } = await this.notesFromBefore(userId);
    if (!notes.length) return;
    const books = new Set(notes.map((note) => note.notebookId));
    const needed = new Set(notes.flatMap((note) => [...collectReferencedAssetIds(note)]));
    await LocalWorkspace.getLocalWorkspace(userId).getRepository().addRecords({
      notebooks: stored.notebooks.filter((notebook) => books.has(notebook.id)).map((notebook) => ({ ...notebook, archived: false })),
      notes,
      assets: stored.assets.filter((asset) => needed.has(asset.id) || needed.has(asset.hash)),
    });
    // So the next person to log in here is not offered them.
    await LocalWorkspace.getLocalWorkspace(NOBODY).getRepository().getDatabase().runTransaction(['metadata'], 'readwrite', (ctx) => {
      ctx.put('metadata', BROUGHT_OVER, { key: BROUGHT_OVER, ids: [...brought, ...notes.map((note) => note.id)] });
    });
  }

  /** Subscribes to workspace changes made by another tab (already re-read from IndexedDB). */
  onExternalChange(userId: string | null | undefined, listener: () => void): () => void {
    if (typeof window === 'undefined') return () => undefined;
    return LocalWorkspace.getLocalWorkspace(userId || 'local-user').onExternalChange(listener);
  }

  /** Last state loaded or saved in this tab, used to render instantly on remount. */
  getInitialState(userId?: string | null): NotesStateEntity {
    const memory = memoryNotesStateByUser.get(userId || 'anon');
    return structuredClone(memory ?? EMPTY_NOTES_STATE);
  }

  /**
   * Loads notes from IndexedDB, the single local source of truth (U1). The legacy MongoDB
   * snapshot is no longer read here; it is only imported once by the migration preflight.
   */
  async load(userId?: string | null): Promise<NotesStateEntity> {
    if (typeof window === 'undefined') return structuredClone(EMPTY_NOTES_STATE);
    const targetUserId = userId || 'local-user';
    const workspace = LocalWorkspace.getLocalWorkspace(targetUserId);
    let snapshot = await workspace.open({ userId: targetUserId });
    if (await this.importLegacyStateOnce(snapshot.notesState, targetUserId, userId)) {
      snapshot = await workspace.open({ userId: targetUserId });
    }
    // Drop the old cache only once IndexedDB holds the data, so a failed import keeps its source.
    if (snapshot.notesState.notebooks.length || snapshot.notesState.notes.length) dropLegacyNotesCache();
    memoryNotesStateByUser.set(userId || 'anon', snapshot.notesState);
    return snapshot.notesState;
  }

  /**
   * One-time import for a device whose IndexedDB workspace is empty and has never been
   * migrated: the old localStorage cache first, otherwise the legacy server snapshot.
   * Returns true when records were imported. A receipt prevents any later re-import.
   */
  private async importLegacyStateOnce(
    local: NotesStateEntity,
    targetUserId: string,
    userId?: string | null,
  ): Promise<boolean> {
    if (local.notebooks.length || local.notes.length) return false;
    const repository = LocalWorkspace.getLocalWorkspace(targetUserId).getRepository();
    const receipt = await repository.getDatabase().runTransaction(['metadata'], 'readonly', (ctx) =>
      ctx.get('metadata', 'legacyMigrationReceipt'),
    );
    if (receipt) return false;

    const source = readLegacyNotesCache(userId) ?? (userId ? await fetchLegacyServerState() : null);
    if (!source || (!source.notebooks.length && !source.notes.length)) return false;
    try {
      await this.migrateLegacyState(source, targetUserId);
      return true;
    } catch (error) {
      // Another tab may have imported first (the workspace is no longer empty).
      console.warn('[notes] Legacy import skipped:', error);
      return false;
    }
  }

  /**
   * Persists the difference between `baseline` (the state this tab last loaded or saved) and
   * `state`. Only records this tab changed are written and only records it removed are
   * deleted, so a tab with an older view never overwrites or deletes another tab's newer
   * notes (S1/U2). Without a baseline every differing record is written (imports only).
   */
  async save(
    state: NotesStateEntity,
    userId?: string | null,
    baseline?: NotesStateEntity | null,
  ): Promise<NotesSaveResult> {
    const memoryKey = userId || 'anon';
    if (typeof window === 'undefined') {
      return {
        ok: false,
        localSaved: false,
        data: state,
        error: 'Notes cannot be persisted during server rendering',
      };
    }

    try {
      await this.syncWithLocalWorkspace(state, userId, baseline);
    } catch (err) {
      return {
        ok: false,
        localSaved: false,
        data: state,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    // No full-state PATCH to the legacy API (U2/U3): GitHub sync runs from the IndexedDB outbox.
    memoryNotesStateByUser.set(memoryKey, state);
    return { ok: true, localSaved: true, data: state };
  }

  async syncWithLocalWorkspace(
    state: NotesStateEntity,
    userId?: string | null,
    baseline?: NotesStateEntity | null,
  ): Promise<void> {
    if (typeof window === 'undefined') return;
    const targetUserId = userId || 'local-user';
    const workspace = LocalWorkspace.getLocalWorkspace(targetUserId);
    const repo = workspace.getRepository();
    await repo.initialize();
    const requireSaved = (receipt: { ok: boolean; error?: string }) => {
      if (!receipt.ok) throw new Error(receipt.error || 'Local workspace transaction failed');
    };

    // State updates are immutable, so an unchanged record keeps its object identity.
    const baselineNotebooks = new Map(baseline?.notebooks.map((nb) => [nb.id, nb]));
    const baselineNotes = new Map(baseline?.notes.map((note) => [note.id, note]));
    const changedNotebooks = baseline
      ? state.notebooks.filter((nb) => baselineNotebooks.get(nb.id) !== nb)
      : state.notebooks;
    const changedNotes = baseline
      ? state.notes.filter((note) => baselineNotes.get(note.id) !== note)
      : state.notes;

    // 1. Sync notebooks (only write when new or semantically changed)
    for (const nb of changedNotebooks) {
      const existingNb = await repo.getNotebook<Record<string, unknown>>(nb.id);
      if (existingNb && isNotebookUnchanged(existingNb, nb)) {
        continue;
      }
      requireSaved(await workspace.saveNotebook({
        id: nb.id,
        title: nb.title,
        description: nb.description,
        color: nb.color,
        icon: nb.icon,
        favorite: nb.favorite ?? false,
        archived: nb.archived ?? false,
        collapsed: nb.collapsed ?? false,
        order: nb.order ?? 0,
        ...(nb.examOn && { examOn: nb.examOn }),
        ...(nb.away && { away: true }),
        ...(nb.parentId && { parentId: nb.parentId }),
        ...(nb.noteStyle && { noteStyle: nb.noteStyle }),
        createdAt: nb.createdAt,
        updatedAt: resolveMonotonicUpdatedAt(existingNb?.updatedAt as string | undefined, nb.updatedAt),
        // The stored one is the newer: only `client/capture/store` changes it. A notebook brought back has none stored.
        capture: (existingNb as unknown as NotebookRecord | null)?.capture ?? nb.capture,
      }));
    }

    // 2. Sync notes (only write when new or semantically changed)
    for (const note of changedNotes) {
      if (note.contentType === 'canvas') {
        const existingNote = await repo.getNote(note.id);
        if (existingNote && existingNote.contentType === 'canvas') {
          if (isNoteMetadataUnchanged(existingNote as unknown as Record<string, unknown>, note)) {
            continue;
          }
          requireSaved(await workspace.exclusively(async () => {
            const stored = (await repo.getNote(note.id)) ?? existingNote;
            return workspace.apply({
            type: 'save_canvas_note',
            note: {
              ...(stored.contentType === 'canvas' ? stored : existingNote),
              title: note.title,
              notebookId: note.notebookId,
              order: note.order ?? 0,
              updatedAt: resolveMonotonicUpdatedAt(stored.updatedAt, note.updatedAt),
              tags: note.tags || [],
              favorite: note.favorite ?? false,
              archived: note.archived ?? false,
              away: note.away ? true : undefined,
            },
            });
          }));
        } else {
          const legacyDoc = await canvasRepository.load(note.id);
          let sceneObj: { elements: unknown[]; appState: unknown; files: Record<string, unknown> } = {
            elements: [],
            appState: {},
            files: {},
          };
          if (legacyDoc?.scene) {
            try {
              sceneObj = JSON.parse(legacyDoc.scene);
            } catch {}
          }
          requireSaved(await workspace.saveCanvasScene(note.id, sceneObj, {
            title: note.title,
            notebookId: note.notebookId,
          }));
        }
      } else if (note.contentType === 'kanban') {
        const existingNote = await repo.getNote(note.id);
        const existingKanbanData = existingNote?.contentType === 'kanban' ? existingNote.kanbanData : undefined;
        const effectiveCols = (note.kanbanColumns && note.kanbanColumns.length > 0)
          ? note.kanbanColumns
          : DEFAULT_BOARD_COLUMNS;
        const nextKanbanData = toKanbanNoteData(effectiveCols, note.kanbanCards, note.kanbanBoard, existingKanbanData);
        if (
          existingNote &&
          existingNote.contentType === 'kanban' &&
          isNoteMetadataUnchanged(existingNote as unknown as Record<string, unknown>, note) &&
          canonicalJsonStringify(existingNote.kanbanData) === canonicalJsonStringify(nextKanbanData)
        ) {
          continue;
        }
        requireSaved(await workspace.apply({
          type: 'save_kanban_note',
          note: {
            id: note.id,
            notebookId: note.notebookId,
            title: note.title,
            order: note.order ?? 0,
            createdAt: existingNote?.createdAt || note.createdAt || new Date().toISOString(),
            updatedAt: resolveMonotonicUpdatedAt(existingNote?.updatedAt, note.updatedAt),
            ownerId: note.ownerId,
            tags: note.tags || [],
            favorite: note.favorite ?? false,
            archived: note.archived ?? false,
            ...(note.away && { away: true }),
            contentType: 'kanban',
            kanbanData: nextKanbanData,
          },
        }));
      }
    }

    // 3–4. Remove deleted notebooks and notes. With a baseline only records this tab removed
    // are deleted; records it never saw (created in another tab or pulled) are left alone.
    const stateNotebookIds = new Set(state.notebooks.map((nb) => nb.id));
    const stateNoteIds = new Set(state.notes.map((n) => n.id));
    const notebookCandidates = baseline ? baseline.notebooks : await repo.getAllNotebooks();
    const noteCandidates = baseline ? baseline.notes : await repo.getAllNotes();
    for (const existing of notebookCandidates) {
      if (!stateNotebookIds.has(existing.id)) {
        requireSaved(await workspace.deleteEntity('notebook', existing.id));
      }
    }
    for (const existing of noteCandidates) {
      if (!stateNoteIds.has(existing.id)) {
        requireSaved(await workspace.deleteEntity('note', existing.id));
      }
    }
  }

  async migrateLegacyState(state: NotesStateEntity, userId?: string | null): Promise<void> {
    const targetUserId = userId || 'local-user';
    const workspace = LocalWorkspace.getLocalWorkspace(targetUserId);
    const repository = workspace.getRepository();
    const before = await repository.getSyncSnapshot();
    if (
      before.notebooks.length || before.notes.length || before.assets.length || before.schedules.length || before.outbox.length
    ) {
      throw new Error('Legacy import requires an empty local workspace; existing data was left untouched.');
    }

    await this.syncWithLocalWorkspace(state, targetUserId);
    const inventory = await repository.getMigrationInventory();
    const after = await repository.getSyncSnapshot();
    const projection = (value: NotesStateEntity) => ({
      notebooks: value.notebooks.map(({ id, title, color, order }) => ({ id, title, color, order })).sort((a, b) => a.id.localeCompare(b.id)),
      notes: value.notes.map(({ id, title, notebookId, contentType, order }) => ({ id, title, notebookId, contentType, order })).sort((a, b) => a.id.localeCompare(b.id)),
    });
    const importedProjection = {
      notebooks: after.notebooks.map(({ id, title, color, order }) => ({ id, title, color, order })).sort((a, b) => a.id.localeCompare(b.id)),
      notes: after.notes.map(({ id, title, notebookId, contentType, order }) => ({ id, title, notebookId, contentType, order })).sort((a, b) => a.id.localeCompare(b.id)),
    };
    const sourceHash = computeSha256(canonicalJsonStringify(projection(state)));
    const importedHash = computeSha256(canonicalJsonStringify(importedProjection));
    if (
      inventory.counts.notebooks !== state.notebooks.length ||
      inventory.counts.notes !== state.notes.length ||
      sourceHash !== importedHash
    ) {
      throw new Error('Legacy notes import verification failed; the original local cache was retained.');
    }
    await repository.getDatabase().runTransaction(['metadata'], 'readwrite', (ctx) => {
      ctx.put('metadata', 'legacyMigrationReceipt', {
        key: 'legacyMigrationReceipt', schemaVersion: 1, importedAt: new Date().toISOString(),
        counts: inventory.counts, hashes: inventory.hashes, assetBytes: inventory.assetBytes,
        serializedBytes: inventory.serializedBytes, sourceHash,
      });
    });
  }

  async mergeLegacyServerState(source: NotesStateEntity, userId?: string | null): Promise<void> {
    const targetUserId = userId || 'local-user';
    const workspace = LocalWorkspace.getLocalWorkspace(targetUserId);
    const repo = workspace.getRepository();
    const local = workspace.getNotesState();
    const localNoteIds = new Set(local.notes.map((note) => note.id));
    const legacyCanvases = new Set(canvasRepository.getLegacyStorageInventory().map((entry) => entry.noteId));
    const incompleteCanvasIds = source.notes
      .filter((note) => note.contentType === 'canvas' && !localNoteIds.has(note.id) && !legacyCanvases.has(note.id))
      .map((note) => note.id);
    if (incompleteCanvasIds.length) {
      throw new Error(`Legacy server canvas scenes are unavailable on this device: ${incompleteCanvasIds.join(', ')}`);
    }

    const mergeById = <T extends { id: string }>(localItems: T[], sourceItems: T[]) => {
      const merged = new Map(localItems.map((item) => [item.id, item]));
      const collisions: Array<{ local: T; legacy: T }> = [];
      for (const item of sourceItems) {
        const existing = merged.get(item.id);
        if (!existing) merged.set(item.id, item);
        else if (canonicalJsonStringify(existing) !== canonicalJsonStringify(item)) {
          collisions.push({ local: existing, legacy: item });
        }
      }
      return { items: Array.from(merged.values()), collisions };
    };
    const notebooks = mergeById(local.notebooks, source.notebooks || []);
    const notes = mergeById(local.notes, source.notes || []);
    const mergedState: NotesStateEntity = {
      ...local,
      notebooks: notebooks.items,
      notes: notes.items,
      selectedNotebookId: local.selectedNotebookId || notebooks.items[0]?.id || null,
      selectedNoteId: local.selectedNoteId || notes.items[0]?.id || null,
    };

    const collisionRecords = [...notebooks.collisions.map((entry) => ({ entityType: 'notebook', ...entry })),
      ...notes.collisions.map((entry) => ({ entityType: 'note', ...entry }))];
    if (collisionRecords.length) {
      await repo.getDatabase().runTransaction(['conflicts'], 'readwrite', (ctx) => {
        for (const entry of collisionRecords) {
          const localHash = computeSha256(canonicalJsonStringify(entry.local));
          const legacyHash = computeSha256(canonicalJsonStringify(entry.legacy));
          const id = `legacy-${computeSha256(`${entry.entityType}:${entry.local.id}:${localHash}:${legacyHash}`)}`;
          ctx.put('conflicts', id, {
            id, entityType: entry.entityType, entityId: entry.local.id,
            recoveredAutomatically: true, source: 'legacy-server',
            localVersion: entry.local, remoteVersion: entry.legacy,
            localHash, remoteHash: legacyHash, detectedAt: new Date().toISOString(),
          });
        }
      });
    }

    await this.syncWithLocalWorkspace(mergedState, targetUserId);
    const inventory = await repo.getMigrationInventory();
    const after = await repo.getSyncSnapshot();
    const expectedNoteIds = new Set(mergedState.notes.map((note) => note.id));
    const expectedNotebookIds = new Set(mergedState.notebooks.map((notebook) => notebook.id));
    if (
      after.notes.length !== expectedNoteIds.size || after.notebooks.length !== expectedNotebookIds.size ||
      after.notes.some((note) => !expectedNoteIds.has(note.id)) ||
      after.notebooks.some((notebook) => !expectedNotebookIds.has(notebook.id))
    ) {
      throw new Error('Legacy server workspace merge verification failed; the MongoDB source was retained.');
    }
    const sourceHash = computeSha256(canonicalJsonStringify({
      notebooks: [...(source.notebooks || [])].sort((a, b) => a.id.localeCompare(b.id)),
      notes: [...(source.notes || [])].sort((a, b) => a.id.localeCompare(b.id)),
    }));
    await repo.getDatabase().runTransaction(['metadata'], 'readwrite', (ctx) => {
      ctx.put('metadata', 'legacyServerMergeReceipt', {
        key: 'legacyServerMergeReceipt', schemaVersion: 1, importedAt: new Date().toISOString(),
        counts: { notebooks: source.notebooks?.length || 0, notes: source.notes?.length || 0 },
        sourceHash, localInventory: { counts: inventory.counts, hashes: inventory.hashes },
      });
    });
  }
}

export const notesRepository = new NotesRepository();
