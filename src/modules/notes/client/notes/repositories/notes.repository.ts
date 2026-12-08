import type { NotesStateEntity } from '../models/notes.models';
import { LocalWorkspace } from '@/src/modules/notes/client/personal-workspace/local/facade';
import { canvasRepository } from './canvas.repository';
import { canonicalJsonStringify, computeSha256 } from '@/src/modules/notes/shared/personal-workspace/serialization';

const EMPTY_NOTES_STATE: NotesStateEntity = {
  notebooks: [],
  notes: [],
  selectedNotebookId: null,
  selectedNoteId: null,
  notebookSort: 'manual',
  noteSort: 'manual',
  filter: 'all',
};

const NOTES_CACHE_PREFIX = 'sidequest_notes_state_v1:';
const memoryNotesStateByUser = new Map<string, NotesStateEntity>();

export interface NotesSaveResult {
  ok: boolean;
  localSaved: boolean;
  remoteSaved: boolean;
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
    Boolean(existing.favorite) === Boolean(incoming.favorite) &&
    Boolean(existing.shared) === Boolean(incoming.shared) &&
    Boolean(existing.archived) === Boolean(incoming.archived) &&
    Boolean(existing.collapsed) === Boolean(incoming.collapsed) &&
    (existing.order ?? 0) === (incoming.order ?? 0)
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
    Boolean(existing.shared) === Boolean(incoming.shared) &&
    Boolean(existing.archived) === Boolean(incoming.archived) &&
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

export class NotesRepository {
  private getCacheKey(userId?: string | null): string {
    return `${NOTES_CACHE_PREFIX}${userId || 'anon'}`;
  }

  getInitialState(userId?: string | null): NotesStateEntity {
    const memoryKey = userId || 'anon';
    const memory = memoryNotesStateByUser.get(memoryKey);
    if (memory) return structuredClone(memory);
    if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'test') {
      try {
        const raw = localStorage.getItem(this.getCacheKey(userId));
        if (raw) {
          const parsed = JSON.parse(raw) as NotesStateEntity;
          if (parsed && Array.isArray(parsed.notebooks) && Array.isArray(parsed.notes)) {
            memoryNotesStateByUser.set(memoryKey, parsed);
            return structuredClone(parsed);
          }
        }
      } catch {}
    }
    return structuredClone(EMPTY_NOTES_STATE);
  }

  async load(userId?: string | null): Promise<NotesStateEntity> {
    if (typeof window === 'undefined') return structuredClone(EMPTY_NOTES_STATE);
    const memoryKey = userId || 'anon';
    let localState: NotesStateEntity | null = null;
    try {
      const targetUserId = userId || 'local-user';
      const snapshot = await LocalWorkspace.getLocalWorkspace(targetUserId).open({ userId: targetUserId });
      localState = snapshot.notesState;
      if (snapshot.pendingOutbox.length > 0) {
        memoryNotesStateByUser.set(memoryKey, localState);
        return localState;
      }
    } catch {}

    try {
      const response = await fetch('/api/workspace/notes');
      if (response.status === 401) {
        return localState || this.getInitialState(userId);
      }
      if (!response.ok) throw new Error('Failed to fetch notes');
      const remote = (await response.json()) as NotesStateEntity;
      // IndexedDB is authoritative. The legacy API snapshot may be stale (a failed PATCH,
      // another device, an older tab), so it only fills in records that are missing
      // locally or strictly newer than the local copy. It never replaces newer local edits.
      const loaded = localState ? mergeLegacySnapshot(localState, remote) : remote;
      memoryNotesStateByUser.set(memoryKey, loaded);
      if (process.env.NODE_ENV !== 'test') {
        try {
          localStorage.setItem(this.getCacheKey(userId), JSON.stringify(loaded));
        } catch {}
      }
      return loaded;
    } catch {
      return localState || this.getInitialState(userId);
    }
  }

  async save(
    state: NotesStateEntity,
    userId?: string | null,
  ): Promise<NotesSaveResult> {
    const memoryKey = userId || 'anon';
    if (typeof window === 'undefined') {
      return {
        ok: false,
        localSaved: false,
        remoteSaved: false,
        data: state,
        error: 'Notes cannot be persisted during server rendering',
      };
    }

    try {
      await this.syncWithLocalWorkspace(state, userId);
    } catch (err) {
      return {
        ok: false,
        localSaved: false,
        remoteSaved: false,
        data: state,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    memoryNotesStateByUser.set(memoryKey, state);
    if (process.env.NODE_ENV !== 'test') {
      try {
        localStorage.setItem(this.getCacheKey(userId), JSON.stringify(state));
      } catch {}
    }

    try {
      const response = await fetch('/api/workspace/notes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state),
      });
      if (!response.ok) {
        return { ok: false, localSaved: true, remoteSaved: false, data: state };
      }

      const saved = (await response.json()) as NotesStateEntity;
      memoryNotesStateByUser.set(memoryKey, saved);
      return { ok: true, localSaved: true, remoteSaved: true, data: saved };
    } catch (err) {
      return {
        ok: false,
        localSaved: true,
        remoteSaved: false,
        data: state,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async syncWithLocalWorkspace(state: NotesStateEntity, userId?: string | null): Promise<void> {
    if (typeof window === 'undefined') return;
    const targetUserId = userId || 'local-user';
    const workspace = LocalWorkspace.getLocalWorkspace(targetUserId);
    const repo = workspace.getRepository();
    await repo.initialize();
    const requireSaved = (receipt: { ok: boolean; error?: string }) => {
      if (!receipt.ok) throw new Error(receipt.error || 'Local workspace transaction failed');
    };

    // 1. Sync notebooks (only write when new or semantically changed)
    for (const nb of state.notebooks) {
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
        shared: nb.shared ?? false,
        archived: nb.archived ?? false,
        collapsed: nb.collapsed ?? false,
        order: nb.order ?? 0,
        createdAt: nb.createdAt,
        updatedAt: resolveMonotonicUpdatedAt(existingNb?.updatedAt as string | undefined, nb.updatedAt),
      }));
    }

    // 2. Sync notes (only write when new or semantically changed)
    for (const note of state.notes) {
      if (note.contentType === 'canvas') {
        const existingNote = await repo.getNote(note.id);
        if (existingNote && existingNote.contentType === 'canvas') {
          if (isNoteMetadataUnchanged(existingNote as unknown as Record<string, unknown>, note)) {
            continue;
          }
          requireSaved(await workspace.apply({
            type: 'save_canvas_note',
            note: {
              ...existingNote,
              title: note.title,
              notebookId: note.notebookId,
              order: note.order ?? 0,
              updatedAt: resolveMonotonicUpdatedAt(existingNote.updatedAt, note.updatedAt),
              tags: note.tags || [],
              favorite: note.favorite ?? false,
              shared: note.shared ?? false,
              archived: note.archived ?? false,
            },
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
        const defaultKanbanColumns = [
          { id: 'todo', label: 'To Do' },
          { id: 'inprogress', label: 'In Progress' },
          { id: 'review', label: 'Review' },
          { id: 'done', label: 'Done' },
        ];
        const effectiveCols = (note.kanbanColumns && note.kanbanColumns.length > 0)
          ? note.kanbanColumns
          : defaultKanbanColumns;
        const nextKanbanData = {
          columns: effectiveCols.map((c, i) => ({ id: c.id, title: c.label, order: i })),
          cards: note.kanbanCards || [],
        };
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
            permission: note.permission,
            tags: note.tags || [],
            favorite: note.favorite ?? false,
            shared: note.shared ?? false,
            archived: note.archived ?? false,
            contentType: 'kanban',
            kanbanData: nextKanbanData,
          },
        }));
      }
    }

    // 3. Remove deleted notebooks
    const existingNotebooks = await repo.getAllNotebooks();
    const stateNotebookIds = new Set(state.notebooks.map((nb) => nb.id));
    for (const existing of existingNotebooks) {
      if (!stateNotebookIds.has(existing.id)) {
        requireSaved(await workspace.deleteEntity('notebook', existing.id));
      }
    }

    // 4. Remove deleted notes
    const existingNotes = await repo.getAllNotes();
    const stateNoteIds = new Set(state.notes.map((n) => n.id));
    for (const existing of existingNotes) {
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
