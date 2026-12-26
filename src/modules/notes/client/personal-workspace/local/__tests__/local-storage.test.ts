/**
 * Comprehensive Unit Tests for Production Local Storage Engine & Repository
 * Tests:
 * - src/modules/notes/client/personal-workspace/local/database.ts
 * - src/modules/notes/client/personal-workspace/local/repository.ts
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  PersonalWorkspaceDatabase,
  TransactionAbortError,
  FROZEN_OFFLINE_CAPABILITY_PROMISES,
  ALL_STORE_NAMES,
  type SaveSuccessEvent,
} from '../database';
import { PersonalWorkspaceRepository } from '../repository';
import type { NoteRecord } from '@/src/modules/notes/shared/personal-workspace/contracts';
import {
  FIXTURE_NOTEBOOK,
  FIXTURE_CANVAS_NOTE,
  FIXTURE_CANVAS_ASSET,
  FIXTURE_KANBAN_NOTE,
  SYNTHETIC_ASSET_HASH,
} from './fixtures';

describe('Production Personal Workspace Local Storage Engine & Repository', () => {
  const TEST_USER_1 = 'user-alice-prod';
  const TEST_USER_2 = 'user-bob-prod';
  let repo1: PersonalWorkspaceRepository;

  beforeEach(async () => {
    repo1 = new PersonalWorkspaceRepository(TEST_USER_1, { useMemory: true });
    await repo1.clearAll();
  });

  afterEach(async () => {
    await repo1.clearAll();
  });

  describe('1. Store Names & Account Isolation', () => {
    it('verifies all 8 production stores exist in engine', () => {
      expect(ALL_STORE_NAMES).toEqual([
        'notebooks',
        'notes',
        'assets',
        'outbox',
        'editor_buffers',
        'metadata',
        'conflicts',
        'schedules',
      ]);
    });

    it('strictly isolates storage by userId: workspace_${userId}', async () => {
      const repo2 = new PersonalWorkspaceRepository(TEST_USER_2, { useMemory: true });
      await repo2.clearAll();

      expect(repo1.storageName).toBe(`workspace_${TEST_USER_1}`);
      expect(repo2.storageName).toBe(`workspace_${TEST_USER_2}`);

      // User 1 saves notebook
      const saveRes = await repo1.saveNotebookAtomic(FIXTURE_NOTEBOOK);
      expect(saveRes.ok).toBe(true);

      const user1Notebooks = await repo1.getAllNotebooks();
      expect(user1Notebooks).toHaveLength(1);
      expect(user1Notebooks[0].id).toBe(FIXTURE_NOTEBOOK.id);

      // User 2 sees zero notebooks
      const user2Notebooks = await repo2.getAllNotebooks();
      expect(user2Notebooks).toHaveLength(0);

      await repo2.clearAll();
    });

    it('rejects initialization with empty or whitespace userId', () => {
      expect(() => new PersonalWorkspaceRepository('')).toThrow(
        'User ID is required for account-scoped repository',
      );
      expect(() => new PersonalWorkspaceRepository('   ')).toThrow(
        'User ID is required for account-scoped repository',
      );
      expect(() => new PersonalWorkspaceDatabase('')).toThrow(
        'User ID is required for account-scoped repository',
      );
      expect(() => new PersonalWorkspaceDatabase('   ')).toThrow(
        'User ID is required for account-scoped repository',
      );
      expect(() => new PersonalWorkspaceDatabase('workspace_')).toThrow(
        'User ID is required for account-scoped repository',
      );
    });
  });

  it('serializes concurrent transactions so neither staged snapshot overwrites the other', async () => {
    const db = new PersonalWorkspaceDatabase(TEST_USER_1, { useMemory: true });
    await db.clear();

    await Promise.all([
      db.runTransaction(['metadata'], 'readwrite', async (ctx) => {
        await Promise.resolve();
        ctx.put('metadata', 'first', { value: 1 });
      }),
      db.runTransaction(['metadata'], 'readwrite', async (ctx) => {
        await Promise.resolve();
        ctx.put('metadata', 'second', { value: 2 });
      }),
    ]);

    const values = await db.runTransaction(['metadata'], 'readonly', (ctx) => ctx.getAll('metadata'));
    expect(values).toEqual([{ value: 1 }, { value: 2 }]);
  });

  it('applies a verified remote snapshot without overwriting dirty local rows or queuing remote writes', async () => {
    const localNotebook = { ...FIXTURE_NOTEBOOK, title: 'Pending local title' };
    await repo1.saveNotebookAtomic(localNotebook, 'create');
    const pendingBefore = await repo1.getPendingOutbox();
    const remoteNotebook = { ...FIXTURE_NOTEBOOK, id: 'remote-notebook', title: 'Remote title' };
    const remoteApplied = vi.fn();
    const unsubscribe = repo1.onRemoteSnapshotApplied(remoteApplied);

    await repo1.applyRemoteSnapshot(
      {
        notebooks: [remoteNotebook, { ...FIXTURE_NOTEBOOK, title: 'Stale remote title' }],
        notes: [],
        assets: [],
        schedules: [],
      },
      'verified-commit-sha',
    );
    unsubscribe();

    expect(remoteApplied).toHaveBeenCalledOnce();
    expect((await repo1.getNotebook(FIXTURE_NOTEBOOK.id))?.title).toBe('Pending local title');
    expect((await repo1.getNotebook('remote-notebook'))?.title).toBe('Remote title');
    expect(await repo1.getRemoteBaseCommitSha()).toBe('verified-commit-sha');
    expect(await repo1.getPendingOutbox()).toEqual(pendingBefore);
  });

  describe('another repository', () => {
    const note = FIXTURE_CANVAS_NOTE as unknown as NoteRecord;
    const records = (notes: NoteRecord[]) => ({ notebooks: [FIXTURE_NOTEBOOK], notes, assets: [], schedules: [] });
    const empty = { notebooks: [], notes: [], assets: [], schedules: [] };
    const queued = async () => (await repo1.getPendingOutbox()).map((entry) => entry.entityId).sort();

    it('keeps what is here and queues it, instead of deleting it', async () => {
      await repo1.applyRemoteSnapshot(records([note]), 'sha-a', 'me/first');
      expect(await queued()).toEqual([]);
      await repo1.applyRemoteSnapshot({ ...empty, notes: [{ ...note, id: 'theirs' }] }, 'sha-b', 'me/second');
      expect(await repo1.getNote(note.id)).toEqual(note);
      expect(await repo1.getNotebook(FIXTURE_NOTEBOOK.id)).toEqual(FIXTURE_NOTEBOOK);
      expect(await repo1.getNote('theirs')).toBeTruthy();
      expect(await queued()).toEqual([FIXTURE_NOTEBOOK.id, note.id].sort());
    });

    it('keeps both versions of a note that is in both', async () => {
      await repo1.applyRemoteSnapshot(records([note]), 'sha-a', 'me/first');
      const conflicts = await repo1.applyRemoteSnapshot(records([{ ...note, title: 'Older' }]), 'sha-b', 'me/second');
      expect((await repo1.getNote(note.id))?.title).toBe(note.title);
      expect(conflicts).toMatchObject([{ entityId: note.id, remoteVersion: { title: 'Older' } }]);
    });

    it('still follows deletions in the same one', async () => {
      await repo1.applyRemoteSnapshot(records([note]), 'sha-a', 'me/first');
      await repo1.applyRemoteSnapshot(records([]), 'sha-b', 'Me/First');
      expect(await repo1.getNote(note.id)).toBeFalsy();
      expect(await queued()).toEqual([]);
    });

    it('is noticed on a device that synced before repositories were written down', async () => {
      await repo1.applyRemoteSnapshot(records([note]), 'sha-a');
      await repo1.applyRemoteSnapshot(empty, 'sha-b', 'me/second');
      expect(await repo1.getNote(note.id)).toEqual(note);
    });
  });

  it('builds a migration inventory with counts and hashes without changing the outbox', async () => {
    await repo1.saveNotebookAtomic(FIXTURE_NOTEBOOK, 'create');
    const before = await repo1.getPendingOutbox();

    const inventory = await repo1.getMigrationInventory();

    expect(inventory.schemaVersion).toBe(1);
    expect(inventory.counts).toMatchObject({ notebooks: 1, notes: 0, pendingOutbox: before.length });
    expect(inventory.hashes[`notebook:${FIXTURE_NOTEBOOK.id}`]).toMatch(/^[0-9a-f]{64}$/);
    expect(inventory.serializedBytes).toBeGreaterThan(0);
    expect(await repo1.getPendingOutbox()).toEqual(before);
  });

  it('archives both same-record versions once when local and remote diverge from a common base', async () => {
    const baseNote = FIXTURE_CANVAS_NOTE as unknown as NoteRecord;
    await repo1.applyRemoteSnapshot({
      notebooks: [FIXTURE_NOTEBOOK], notes: [baseNote], assets: [], schedules: [],
    }, 'shared-base-sha');
    const localVersion = { ...baseNote, title: 'Local edit' };
    const remoteVersion = { ...baseNote, title: 'Remote edit' };
    await repo1.saveNoteAtomic(localVersion, 'update');

    const conflicts = await repo1.applyRemoteSnapshot({
      notebooks: [FIXTURE_NOTEBOOK], notes: [remoteVersion], assets: [], schedules: [],
    }, 'remote-diverged-sha');
    const storedConflicts = await repo1.getDatabase().runTransaction(['conflicts'], 'readonly', (ctx) => ctx.getAll('conflicts'));

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({
      entityType: 'note', entityId: baseNote.id, baseCommitSha: 'shared-base-sha',
      localVersion, remoteVersion,
    });
    expect(await repo1.getNote(baseNote.id)).toEqual(localVersion);
    expect(storedConflicts).toHaveLength(1);

    const repeated = await repo1.applyRemoteSnapshot({
      notebooks: [FIXTURE_NOTEBOOK], notes: [remoteVersion], assets: [], schedules: [],
    }, 'remote-diverged-sha');
    expect(repeated).toHaveLength(0);
    expect((await repo1.getDatabase().runTransaction(['conflicts'], 'readonly', (ctx) => ctx.getAll('conflicts')))).toHaveLength(1);
  });

  describe('conflict resolution (S10)', () => {
    const makeConflict = async () => {
      const baseNote = FIXTURE_CANVAS_NOTE as unknown as NoteRecord;
      await repo1.applyRemoteSnapshot({
        notebooks: [FIXTURE_NOTEBOOK], notes: [baseNote], assets: [], schedules: [],
      }, 'base-sha');
      await repo1.saveNoteAtomic({ ...baseNote, title: 'Local edit' }, 'update');
      await repo1.applyRemoteSnapshot({
        notebooks: [FIXTURE_NOTEBOOK], notes: [{ ...baseNote, title: 'Remote edit' }], assets: [], schedules: [],
      }, 'remote-sha');
      const [conflict] = await repo1.listConflicts();
      return { baseNote, conflict };
    };

    it('keep_local drops the record and leaves the local version queued', async () => {
      const { baseNote, conflict } = await makeConflict();
      const pending = await repo1.getPendingOutbox();
      expect((await repo1.resolveConflict(conflict.id, 'keep_local')).ok).toBe(true);
      expect(await repo1.listConflicts()).toHaveLength(0);
      expect((await repo1.getNote<{ title: string }>(baseNote.id))?.title).toBe('Local edit');
      expect(await repo1.getPendingOutbox()).toEqual(pending);
    });

    it('keep_remote replaces local and queues the remote version', async () => {
      const { baseNote, conflict } = await makeConflict();
      await repo1.resolveConflict(conflict.id, 'keep_remote');
      expect((await repo1.getNote<{ title: string }>(baseNote.id))?.title).toBe('Remote edit');
      const pending = (await repo1.getPendingOutbox()).filter((entry) => entry.entityId === baseNote.id);
      expect(pending).toHaveLength(1);
      expect((pending[0].payload as { title: string }).title).toBe('Remote edit');
    });

    it('keep_both saves the remote version as a new note', async () => {
      const { baseNote, conflict } = await makeConflict();
      await repo1.resolveConflict(conflict.id, 'keep_both');
      const notes = await repo1.getAllNotes<{ id: string; title: string }>();
      expect(notes.find((note) => note.id === baseNote.id)?.title).toBe('Local edit');
      expect(notes.some((note) => note.title === 'Remote edit (other device)')).toBe(true);
    });
  });

  describe('2. Atomic Multi-Store Transactions & Outbox Commit', () => {
    it('atomically commits notebook and queues outbox mutation with monotonic generation', async () => {
      let eventPayload: SaveSuccessEvent | null = null;
      repo1.onSaveSuccess((ev) => {
        eventPayload = ev;
      });

      const res = await repo1.saveNotebookAtomic(FIXTURE_NOTEBOOK, 'create');
      expect(res.ok).toBe(true);
      expect(res.committedAt).toBeTruthy();
      expect(res.outboxEntryId).toBeTruthy();

      expect(eventPayload).toBeDefined();
      expect(eventPayload!.entityType).toBe('notebook');
      expect(eventPayload!.entityId).toBe(FIXTURE_NOTEBOOK.id);

      const notebook = await repo1.getNotebook(FIXTURE_NOTEBOOK.id);
      expect(notebook).toEqual(FIXTURE_NOTEBOOK);

      const outbox = await repo1.getPendingOutbox();
      expect(outbox).toHaveLength(1);
      expect(outbox[0].entityType).toBe('notebook');
      expect(outbox[0].mutationType).toBe('create');
      expect(outbox[0].generation).toBe(1);
    });

    it('atomically commits canvas note, embedded assets, outbox, and clears editor buffer', async () => {
      repo1.updateEditorBuffer(FIXTURE_CANVAS_NOTE.id, { draft: 'wip' }, 'canvas', 1);
      expect(repo1.getEditorBuffer(FIXTURE_CANVAS_NOTE.id)).toBeDefined();

      const res = await repo1.saveCanvasNoteAtomic(FIXTURE_CANVAS_NOTE, [FIXTURE_CANVAS_ASSET]);
      expect(res.ok).toBe(true);

      // Verify in-memory buffer was cleared on commit
      expect(repo1.getEditorBuffer(FIXTURE_CANVAS_NOTE.id)).toBeNull();

      // Note stored
      const note = await repo1.getNote(FIXTURE_CANVAS_NOTE.id);
      expect(note).toBeDefined();
      expect(note!.id).toBe(FIXTURE_CANVAS_NOTE.id);

      // Asset stored
      const asset = await repo1.getAsset(FIXTURE_CANVAS_ASSET.id);
      expect(asset).toBeDefined();
      expect(asset!.hash).toBe(SYNTHETIC_ASSET_HASH);

      // Outbox entries created for both note and asset
      const outbox = await repo1.getPendingOutbox();
      expect(outbox.length).toBeGreaterThanOrEqual(2);
      expect(outbox.some((e) => e.entityType === 'note')).toBe(true);
      expect(outbox.some((e) => e.entityType === 'asset')).toBe(true);
    });

    it('atomically commits kanban note mutations', async () => {
      const res = await repo1.saveKanbanNoteAtomic(FIXTURE_KANBAN_NOTE);
      expect(res.ok).toBe(true);

      const note = await repo1.getNote(FIXTURE_KANBAN_NOTE.id);
      expect(note).toBeDefined();
      expect(note!.contentType).toBe('kanban');

      const outbox = await repo1.getPendingOutbox();
      expect(outbox.some((e) => e.entityId === FIXTURE_KANBAN_NOTE.id)).toBe(true);
    });

    it('atomically commits schedule task mutations', async () => {
      const task = {
        id: 'task-test-1',
        title: 'Review Excalidraw GIF fixes',
        date: '2026-10-28',
        status: 'pending' as const,
        priority: 'urgent' as const,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const res = await repo1.saveScheduleTaskAtomic(task);
      expect(res.ok).toBe(true);

      const fetched = await repo1.getScheduleTask('task-test-1');
      expect(fetched).toBeDefined();
      expect(fetched?.title).toBe('Review Excalidraw GIF fixes');
      expect(fetched?.priority).toBe('urgent');

      const allTasks = await repo1.getAllScheduleTasks();
      expect(allTasks.some((t) => t.id === 'task-test-1')).toBe(true);

      const delRes = await repo1.deleteScheduleTaskAtomic('task-test-1');
      expect(delRes.ok).toBe(true);
      expect(await repo1.getScheduleTask('task-test-1')).toBeNull();
    });

    it('atomically deletes an entity and queues delete mutation', async () => {
      await repo1.saveNotebookAtomic(FIXTURE_NOTEBOOK);
      expect(await repo1.getNotebook(FIXTURE_NOTEBOOK.id)).toBeDefined();

      const delRes = await repo1.deleteEntityAtomic('notebook', FIXTURE_NOTEBOOK.id);
      expect(delRes.ok).toBe(true);

      expect(await repo1.getNotebook(FIXTURE_NOTEBOOK.id)).toBeNull();

      const outbox = await repo1.getPendingOutbox();
      const delEntry = outbox.find((e) => e.mutationType === 'delete');
      expect(delEntry).toBeDefined();
      expect(delEntry?.entityId).toBe(FIXTURE_NOTEBOOK.id);
      expect(delEntry?.payload).toBeNull();
    });

    it('acknowledges outbox mutations up to a given generation', async () => {
      await repo1.saveNotebookAtomic(FIXTURE_NOTEBOOK); // gen 1
      await repo1.saveKanbanNoteAtomic(FIXTURE_KANBAN_NOTE); // gen 2

      let outbox = await repo1.getPendingOutbox();
      expect(outbox).toHaveLength(2);

      await repo1.acknowledgeOutboxUpTo(1);

      outbox = await repo1.getPendingOutbox();
      expect(outbox).toHaveLength(1);
      expect(outbox[0].entityId).toBe(FIXTURE_KANBAN_NOTE.id);
      expect(outbox[0].generation).toBe(2);
    });
  });

  describe('3. Transaction Rollback & Failure/Quota Injection', () => {
    it('guarantees 100% rollback on simulated transaction failure with zero half-writes', async () => {
      await repo1.saveNotebookAtomic(FIXTURE_NOTEBOOK);
      const outboxBefore = await repo1.getPendingOutbox();

      const successSpy = vi.fn();
      const errorSpy = vi.fn();
      repo1.onSaveSuccess(successSpy);
      repo1.onSaveError(errorSpy);

      repo1.setSimulateFailure(true, new TransactionAbortError('Simulated crash on disk'));

      const res = await repo1.saveNotebookAtomic(
        { ...FIXTURE_NOTEBOOK, title: 'Corrupted Uncommitted Modification' },
        'update',
      );

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Simulated crash on disk');

      expect(successSpy).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          entityId: FIXTURE_NOTEBOOK.id,
          rolledBack: true,
        }),
      );

      repo1.setSimulateFailure(false);

      // Verify original state preserved completely
      const currentNb = await repo1.getNotebook(FIXTURE_NOTEBOOK.id);
      expect(currentNb?.title).toBe(FIXTURE_NOTEBOOK.title);

      const outboxAfter = await repo1.getPendingOutbox();
      expect(outboxAfter).toEqual(outboxBefore);
    });

    it('guarantees atomic rollback on quota exceeded', async () => {
      repo1.setQuotaBytes(200);

      const res = await repo1.saveCanvasNoteAtomic(FIXTURE_CANVAS_NOTE, [FIXTURE_CANVAS_ASSET]);
      expect(res.ok).toBe(false);
      expect(res.error).toContain('quota limit');

      const notes = await repo1.getAllNotes();
      expect(notes).toHaveLength(0);

      const assets = await repo1.getAllAssets();
      expect(assets).toHaveLength(0);

      const outbox = await repo1.getPendingOutbox();
      expect(outbox).toHaveLength(0);
    });
  });

  describe('4. Live Unsaved Editor Buffers', () => {
    it('manages editor buffers and persists them asynchronously for crash recovery', async () => {
      const noteId = 'draft-note-101';
      const draftData = { scene: { shapes: ['circle', 'line'] } };

      repo1.updateEditorBuffer(noteId, draftData, 'canvas', 1);

      const buffer = repo1.getEditorBuffer(noteId);
      expect(buffer).toBeDefined();
      expect(buffer?.noteId).toBe(noteId);
      expect(buffer?.isDirty).toBe(true);
      expect(buffer?.bufferPayload).toEqual(draftData);

      // Wait a tick for async transaction staging
      await new Promise((r) => setTimeout(r, 10));

      const persisted = await repo1.getPersistedEditorBuffer(noteId);
      expect(persisted).toBeDefined();
      expect(persisted?.noteId).toBe(noteId);
      expect(persisted?.bufferPayload).toEqual(draftData);

      repo1.discardEditorBuffer(noteId);
      expect(repo1.getEditorBuffer(noteId)).toBeNull();
    });
  });

  describe('5. Bundle Export & Clean Lossless Import', () => {
    it('exports complete bundle with checksum and losslessly imports into fresh profile', async () => {
      await repo1.saveNotebookAtomic(FIXTURE_NOTEBOOK);
      await repo1.saveCanvasNoteAtomic(FIXTURE_CANVAS_NOTE, [FIXTURE_CANVAS_ASSET]);
      await repo1.saveKanbanNoteAtomic(FIXTURE_KANBAN_NOTE);

      repo1.updateEditorBuffer('draft-buf-01', { text: 'in-progress' }, 'markdown', 1);

      const bundle = await repo1.exportLocalStateBundle(true);
      expect(bundle.formatVersion).toBe('1.0.0');
      expect(bundle.sourceUserId).toBe(TEST_USER_1);
      expect(bundle.checksum).toBeTruthy();
      expect(bundle.committedState.notebooks).toHaveLength(1);
      expect(bundle.committedState.notes).toHaveLength(2);
      expect(bundle.committedState.assets).toHaveLength(1);
      expect(bundle.unsavedBuffers).toHaveLength(1);

      // Fresh user profile
      const repoClean = new PersonalWorkspaceRepository('user-fresh-prod', { useMemory: true });
      await repoClean.clearAll();

      const importResult = await repoClean.importLocalStateBundle(bundle, { restoreBuffers: true });
      expect(importResult.importedCounts.notebooks).toBe(1);
      expect(importResult.importedCounts.notes).toBe(2);
      expect(importResult.importedCounts.assets).toBe(1);
      expect(importResult.importedCounts.buffers).toBe(1);

      const restoredNb = await repoClean.getNotebook(FIXTURE_NOTEBOOK.id);
      expect(restoredNb).toEqual(FIXTURE_NOTEBOOK);

      const restoredNote = await repoClean.getNote(FIXTURE_CANVAS_NOTE.id);
      expect(restoredNote!.id).toBe(FIXTURE_CANVAS_NOTE.id);

      const restoredBuffer = repoClean.getEditorBuffer('draft-buf-01');
      expect(restoredBuffer?.recoveredFromBuffer).toBe(true);

      await repoClean.clearAll();
    });

    it('rejects bundle import if payload is tampered', async () => {
      await repo1.saveNotebookAtomic(FIXTURE_NOTEBOOK);
      const bundle = await repo1.exportLocalStateBundle(false);

      // Tamper with content
      (bundle.committedState.notebooks[0] as Record<string, unknown>).title = 'Illegally Modified Title';

      const repoClean = new PersonalWorkspaceRepository('user-tamper-test', { useMemory: true });
      await expect(repoClean.importLocalStateBundle(bundle)).rejects.toThrow(
        /Bundle checksum mismatch/,
      );
      await repoClean.clearAll();
    });
  });

});
