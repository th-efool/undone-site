// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { notesRepository } from '../notes.repository';
import { CanvasRepository } from '../canvas.repository';
import { LocalWorkspace } from '@/src/modules/notes/client/personal-workspace/local/facade';
import type { NotesStateEntity } from '../../models/notes.models';

describe('NotesRepository -> LocalWorkspace Bridge', () => {
  const TEST_USER = 'test-bridge-user-1';

  beforeEach(async () => {
    LocalWorkspace.resetAllInstances();
    localStorage.clear();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('copies notes from before logging in, once, and leaves the originals', async () => {
    const data = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const image = { id: 'p1', type: 'image', x: 0, y: 0, width: 9, height: 9, fileId: 'f1' };
    const nobody = LocalWorkspace.getLocalWorkspace('local-user');
    await nobody.open({ userId: 'local-user' });
    await nobody.saveNotebook({ id: 'nb-before', title: 'Before', color: '#000000', favorite: false, archived: false, order: 0 });
    const saved = await nobody.saveCanvasScene('n-before', { elements: [image], appState: {}, files: { f1: { id: 'f1', mimeType: 'image/gif', dataURL: `data:image/gif;base64,${data}` } } }, { title: 'Before', notebookId: 'nb-before' });
    expect(saved.ok).toBe(true);
    const original = await nobody.getRepository().getNote('n-before');

    expect((await notesRepository.notesFromBefore('maya')).notes).toHaveLength(1);
    expect(await LocalWorkspace.getLocalWorkspace('maya').getRepository().getAllNotes()).toHaveLength(0);
    await notesRepository.bringOver('maya');

    const mine = await LocalWorkspace.getLocalWorkspace('maya').getRepository().getSyncSnapshot();
    expect(mine.notes).toEqual([original]);
    expect(mine.notebooks.map(({ id }) => id)).toEqual(['nb-before']);
    expect(mine.assets.map(({ base64Data }) => base64Data)).toEqual([data]);
    expect(mine.outbox.map(({ entityType }) => entityType).sort()).toEqual(['asset', 'note', 'notebook']);
    expect(await nobody.getRepository().getNote('n-before')).toEqual(original);
    expect((await notesRepository.notesFromBefore('maya')).notes).toHaveLength(0);
    expect((await notesRepository.notesFromBefore('sam')).notes).toHaveLength(0);
  });

  it('inventories legacy canvas primary and backup snapshots without modifying them', () => {
    const primary = JSON.stringify({ elements: [], appState: { viewBackgroundColor: '#fff' } });
    const backup = JSON.stringify({ elements: [], appState: { viewBackgroundColor: '#000' } });
    localStorage.setItem('sidequesthq.canvas.note-legacy', primary);
    localStorage.setItem('sidequesthq.canvas.backup.note-legacy', backup);

    const inventory = new CanvasRepository().getLegacyStorageInventory();

    expect(inventory).toEqual([expect.objectContaining({
      noteId: 'note-legacy', hasPrimary: true, hasBackup: true, differs: true,
    })]);
    expect(localStorage.getItem('sidequesthq.canvas.note-legacy')).toBe(primary);
    expect(localStorage.getItem('sidequesthq.canvas.backup.note-legacy')).toBe(backup);
  });

  it('mirrors state into LocalWorkspace and creates outbox mutations', async () => {
    const workspace = LocalWorkspace.getLocalWorkspace(TEST_USER);
    await workspace.open({ userId: TEST_USER });

    const state: NotesStateEntity = {
      notebooks: [
        {
          id: 'nb-monkey',
          title: 'Monkey King Adventures',
          description: 'Journey notes',
          color: '#e11d48',
          favorite: true,          archived: false,
          collapsed: false,
          order: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      notes: [
        {
          id: 'note-pikachu',
          notebookId: 'nb-monkey',
          title: 'Pikachu Sketch',
          contentType: 'canvas',
          order: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          ownerId: TEST_USER,          tags: ['electric', 'starter'],
          favorite: true,          archived: false,          linkedConceptIds: [],
          linkedResourceIds: [],
          learningPathId: null,
          revision: 1,
        },
      ],
      selectedNotebookId: 'nb-monkey',
      selectedNoteId: 'note-pikachu',
      notebookSort: 'manual',
      noteSort: 'manual',
      filter: 'all',
    };

    await notesRepository.syncWithLocalWorkspace(state, TEST_USER);

    // Verify notebooks in IndexedDB
    const idbNotebooks = await workspace.getRepository().getAllNotebooks();
    expect(idbNotebooks).toHaveLength(1);
    expect(idbNotebooks[0].id).toBe('nb-monkey');
    expect(idbNotebooks[0].title).toBe('Monkey King Adventures');

    // Verify notes in IndexedDB
    const idbNotes = await workspace.getRepository().getAllNotes();
    expect(idbNotes).toHaveLength(1);
    expect(idbNotes[0].id).toBe('note-pikachu');
    expect(idbNotes[0].title).toBe('Pikachu Sketch');

    // Verify outbox mutations were generated for GitHub sync!
    const outbox = await workspace.getRepository().getPendingOutbox();
    expect(outbox.length).toBeGreaterThanOrEqual(2);
    const mutationEntities = outbox.map((m) => m.entityId);
    expect(mutationEntities).toContain('nb-monkey');
    expect(mutationEntities).toContain('note-pikachu');

    const staleRemote = { ...state, notebooks: [], notes: [] };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => staleRemote,
    });
    vi.stubGlobal('fetch', fetchMock);
    const reloaded = await notesRepository.load(TEST_USER);
    expect(reloaded.notes.map((note) => note.id)).toContain('note-pikachu');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('imports legacy server records additively, verifies the result, and archives same-ID versions', async () => {
    const workspace = LocalWorkspace.getLocalWorkspace(TEST_USER);
    await workspace.open({ userId: TEST_USER });
    const notebook = (id: string, title: string) => ({
      id, title, description: '', color: '#123456', favorite: false,
      archived: false, collapsed: false, order: 0, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    });
    const note = (id: string, title: string) => ({
      id, notebookId: 'nb-legacy', title, contentType: 'kanban' as const, order: 0,
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
      ownerId: TEST_USER, tags: [], favorite: false,
      archived: false, linkedConceptIds: [], linkedResourceIds: [],
      learningPathId: null, revision: 1, kanbanCards: [], kanbanColumns: [],
    });
    await notesRepository.syncWithLocalWorkspace({
      notebooks: [notebook('nb-legacy', 'Local notebook')], notes: [note('note-same', 'Local note')],
      selectedNotebookId: 'nb-legacy', selectedNoteId: 'note-same', notebookSort: 'manual', noteSort: 'manual', filter: 'all',
    }, TEST_USER);

    await notesRepository.mergeLegacyServerState({
      notebooks: [notebook('nb-legacy', 'Server notebook'), notebook('nb-server-only', 'Server only')],
      notes: [note('note-same', 'Server note'), note('note-server-only', 'Server only')],
      selectedNotebookId: null, selectedNoteId: null, notebookSort: 'manual', noteSort: 'manual', filter: 'all',
    }, TEST_USER);

    expect((await workspace.getRepository().getAllNotebooks()).map((item) => item.id).sort())
      .toEqual(['nb-legacy', 'nb-server-only']);
    expect((await workspace.getRepository().getAllNotes()).map((item) => item.id).sort())
      .toEqual(['note-same', 'note-server-only']);
    expect((await workspace.getRepository().getNote('note-same'))?.title).toBe('Local note');
    expect(await workspace.getRepository().getDatabase().runTransaction(
      ['conflicts'], 'readonly', (ctx) => ctx.getAll('conflicts'),
    )).toHaveLength(2);
    expect(await workspace.getRepository().getDatabase().runTransaction(
      ['metadata'], 'readonly', (ctx) => ctx.get('metadata', 'legacyServerMergeReceipt'),
    )).toBeTruthy();
  });

  it('reports local quota failure before attempting the legacy API write', async () => {
    const workspace = LocalWorkspace.getLocalWorkspace(TEST_USER);
    await workspace.open({ userId: TEST_USER });
    workspace.getRepository().setSimulateQuotaExceeded(true);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await notesRepository.save({
      notebooks: [{
        id: 'nb-quota', title: 'Notebook', description: '', color: '#000000', favorite: false,
        archived: false, collapsed: false, createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(), order: 0,
      }],
      notes: [], selectedNotebookId: null, selectedNoteId: null, notebookSort: 'manual',
      noteSort: 'manual', filter: 'all',
    }, TEST_USER);

    expect(result.localSaved).toBe(false);
    expect(result.error).toContain('quota');
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('does not report a canvas save when the atomic local transaction fails', async () => {
    const workspace = LocalWorkspace.getLocalWorkspace(TEST_USER);
    await workspace.open({ userId: TEST_USER });
    workspace.getRepository().setSimulateFailure(true, new Error('disk write failed'));
    const canvas = new CanvasRepository();
    canvas.setActiveUserId(TEST_USER);

    const result = await canvas.save({
      noteId: 'canvas-failure', scene: JSON.stringify({ elements: [], appState: {}, files: {} }),
      schemaVersion: 1, savedAt: new Date().toISOString(),
    });

    expect(result).toEqual({ ok: false, error: 'disk write failed' });
  });

  it('removes deleted notes from LocalWorkspace and queues outbox deletion', async () => {
    const workspace = LocalWorkspace.getLocalWorkspace(TEST_USER);
    await workspace.open({ userId: TEST_USER });

    const initial: NotesStateEntity = {
      notebooks: [
        {
          id: 'nb-1',
          title: 'Notebook 1',
          description: '',
          color: '#3b82f6',
          favorite: false,          archived: false,
          collapsed: false,
          order: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      notes: [
        {
          id: 'note-to-delete',
          notebookId: 'nb-1',
          title: 'Will be deleted',
          contentType: 'canvas',
          order: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          ownerId: null,          tags: [],
          favorite: false,          archived: false,          linkedConceptIds: [],
          linkedResourceIds: [],
          learningPathId: null,
          revision: null,
        },
      ],
      selectedNotebookId: 'nb-1',
      selectedNoteId: 'note-to-delete',
      notebookSort: 'manual',
      noteSort: 'manual',
      filter: 'all',
    };

    await notesRepository.syncWithLocalWorkspace(initial, TEST_USER);
    expect(await workspace.getRepository().getAllNotes()).toHaveLength(1);

    // Now sync with note removed
    const updated: NotesStateEntity = {
      ...initial,
      notes: [],
      selectedNoteId: null,
    };

    await notesRepository.syncWithLocalWorkspace(updated, TEST_USER);

    const remainingNotes = await workspace.getRepository().getAllNotes();
    expect(remainingNotes).toHaveLength(0);

    const outbox = await workspace.getRepository().getPendingOutbox();
    const deleteMutation = outbox.find((m) => m.entityId === 'note-to-delete' && m.mutationType === 'delete');
    expect(deleteMutation).toBeDefined();
  });

  it('does not queue duplicate outbox mutations or advance updatedAt on repeated syncWithLocalWorkspace or volatile Excalidraw appState changes', async () => {
    const workspace = LocalWorkspace.getLocalWorkspace(TEST_USER);
    await workspace.open({ userId: TEST_USER });

    const state: NotesStateEntity = {
      notebooks: [
        {
          id: 'nb-diary',
          title: 'Undone diary',
          description: '',
          color: '#ff2b56',
          favorite: false,          archived: false,
          collapsed: false,
          order: 0,
          createdAt: '2026-10-27T12:00:00.000Z',
          updatedAt: '2026-10-27T12:00:00.000Z',
        },
      ],
      notes: [
        {
          id: 'note-pika',
          notebookId: 'nb-diary',
          title: 'pikachu',
          contentType: 'canvas',
          order: 0,
          createdAt: '2026-10-27T12:00:00.000Z',
          updatedAt: '2026-10-27T12:00:00.000Z',
          ownerId: null,          tags: [],
          favorite: false,          archived: false,          linkedConceptIds: [],
          linkedResourceIds: [],
          learningPathId: null,
          revision: null,
        },
      ],
      selectedNotebookId: 'nb-diary',
      selectedNoteId: 'note-pika',
      notebookSort: 'manual',
      noteSort: 'manual',
      filter: 'all',
    };

    await notesRepository.syncWithLocalWorkspace(state, TEST_USER);
    await workspace.saveCanvasScene(
      'note-pika',
      {
        elements: [{ id: 'rect-1', type: 'rectangle', x: 10, y: 20, width: 100, height: 80, versionNonce: 111, updated: 1000 }],
        appState: { viewBackgroundColor: '#ffffff', width: 1253, height: 929, hoveredElementIds: {} },
      },
      { title: 'pikachu', notebookId: 'nb-diary' },
    );

    // Acknowledge initial outbox
    await workspace.getRepository().acknowledgeOutboxUpTo(workspace.getGeneration());
    expect(await workspace.getRepository().getPendingOutbox()).toHaveLength(0);
    const savedBefore = await workspace.getRepository().getNote('note-pika');

    // 1. Re-running syncWithLocalWorkspace with unchanged metadata must be a complete no-op
    await notesRepository.syncWithLocalWorkspace(
      {
        ...state,
        notes: [{ ...state.notes[0], updatedAt: '2026-10-27T16:30:00.000Z' }],
      },
      TEST_USER,
    );
    expect(await workspace.getRepository().getPendingOutbox()).toHaveLength(0);

    // 2. Saving canvas scene where only volatile appState (width/height/hover) or element versionNonce changed must be a no-op
    await workspace.saveCanvasScene(
      'note-pika',
      {
        elements: [{ id: 'rect-1', type: 'rectangle', x: 10, y: 20, width: 100, height: 80, versionNonce: 999, updated: 2000 }],
        appState: { viewBackgroundColor: '#ffffff', width: 1254, height: 930, hoveredElementIds: { 'rect-1': true } },
      },
      { title: 'pikachu', notebookId: 'nb-diary' },
    );
    expect(await workspace.getRepository().getPendingOutbox()).toHaveLength(0);
    const savedAfter = await workspace.getRepository().getNote('note-pika');
    expect(savedAfter?.updatedAt).toBe(savedBefore?.updatedAt);
    expect((savedAfter as { canvasData?: { appState?: Record<string, unknown> } })?.canvasData?.appState?.width).toBeUndefined();
  });

  describe('baseline (delta) saves across tabs', () => {
    const now = () => new Date().toISOString();
    const notebook = (id: string, title: string) => ({
      id, title, description: '', color: '#000000', favorite: false,
      archived: false, collapsed: false, order: 0, createdAt: now(), updatedAt: now(),
    });
    const stateWith = (notebooks: NotesStateEntity['notebooks']): NotesStateEntity => ({
      notebooks, notes: [], selectedNotebookId: null, selectedNoteId: null,
      notebookSort: 'manual', noteSort: 'manual', filter: 'all',
    });

    it('never deletes records the saving tab has not seen', async () => {
      const user = 'delta-user-1';
      const workspace = LocalWorkspace.getLocalWorkspace(user);
      await workspace.open({ userId: user });
      const shared = notebook('nb-shared', 'Shared');
      const baseline = stateWith([shared]);
      expect((await notesRepository.save(baseline, user)).localSaved).toBe(true);

      // "Tab A" creates a notebook that this tab's baseline does not contain.
      expect((await workspace.saveNotebook(notebook('nb-from-tab-a', 'From tab A'))).ok).toBe(true);

      // This tab only renames its own notebook.
      const renamed = { ...shared, title: 'Shared (renamed)', updatedAt: now() };
      const result = await notesRepository.save(stateWith([renamed]), user, baseline);

      expect(result.localSaved).toBe(true);
      expect(await workspace.getRepository().getNotebook('nb-from-tab-a')).toBeTruthy();
      expect((await workspace.getRepository().getNotebook<{ title: string }>('nb-shared'))?.title).toBe('Shared (renamed)');
    });

    it('does not overwrite another tab\'s newer edit of a record this tab did not change', async () => {
      const user = 'delta-user-2';
      const workspace = LocalWorkspace.getLocalWorkspace(user);
      await workspace.open({ userId: user });
      const first = notebook('nb-1', 'One');
      const second = notebook('nb-2', 'Two');
      const baseline = stateWith([first, second]);
      await notesRepository.save(baseline, user);

      // Another tab edits nb-2.
      await workspace.saveNotebook({ ...second, title: 'Two (edited in tab A)', updatedAt: now() });

      // This tab (stale copy of nb-2) edits only nb-1.
      await notesRepository.save(stateWith([{ ...first, title: 'One (edited here)', updatedAt: now() }, second]), user, baseline);

      expect((await workspace.getRepository().getNotebook<{ title: string }>('nb-2'))?.title).toBe('Two (edited in tab A)');
    });

    it('deletes a record this tab removed', async () => {
      const user = 'delta-user-3';
      const workspace = LocalWorkspace.getLocalWorkspace(user);
      await workspace.open({ userId: user });
      const keep = notebook('nb-keep', 'Keep');
      const drop = notebook('nb-drop', 'Drop');
      const baseline = stateWith([keep, drop]);
      await notesRepository.save(baseline, user);

      await notesRepository.save(stateWith([keep]), user, baseline);

      expect(await workspace.getRepository().getNotebook('nb-drop')).toBeFalsy();
      expect(await workspace.getRepository().getNotebook('nb-keep')).toBeTruthy();
    });
  });

  const stamp = '2026-01-01T00:00:00Z';
  const testNotebook = {
    id: 'nb', title: 'Notebook', description: '', color: '#123456', favorite: false,
    archived: false, collapsed: false, order: 0, createdAt: stamp, updatedAt: stamp,
  };
  const stateWith = (note: Partial<NotesStateEntity['notes'][number]>): NotesStateEntity => ({
    notebooks: [testNotebook],
    notes: [{
      id: 'note', notebookId: 'nb', title: 'Note', contentType: 'canvas', order: 0, createdAt: stamp, updatedAt: stamp,
      ownerId: null, tags: [], favorite: false, archived: false,
      linkedConceptIds: [], linkedResourceIds: [], learningPathId: null, revision: 1, ...note,
    }],
    selectedNotebookId: 'nb', selectedNoteId: 'note', notebookSort: 'manual', noteSort: 'manual', filter: 'all',
  });

  it('saves a board with cards from the editor and gives the same cards back on reload', async () => {
    const saved = await notesRepository.save(
      stateWith({
        contentType: 'kanban',
        kanbanColumns: [{ id: 'todo', label: 'To Do' }, { id: 'done', label: 'Done' }],
        kanbanCards: [
          { id: 11, column: 'done', label: 'Read chapter', description: 'Ch. 2', type: 'Task', priority: 'high', deadline: '' },
          { id: 11, column: 'todo', label: 'Repeated id', priority: 'not-a-priority' },
        ],
      }),
      TEST_USER,
    );
    expect(saved).toMatchObject({ ok: true });

    LocalWorkspace.getLocalWorkspace(TEST_USER);
    const [note] = (await notesRepository.load(TEST_USER)).notes;
    expect(note.kanbanColumns).toEqual([{ id: 'todo', label: 'To Do' }, { id: 'done', label: 'Done' }]);
    expect(note.kanbanCards).toEqual([
      { id: '11', column: 'done', label: 'Read chapter', description: 'Ch. 2', type: 'Task', priority: 'high', deadline: '' },
      { id: '11-2', column: 'todo', label: 'Repeated id' },
    ]);
  });

  it('recovers a drawing a phone saved into the anonymous workspace, without replacing the user\'s own', async () => {
    const drawing = (id: string) => ({ elements: [{ id, type: 'rectangle' }], appState: {}, files: {} });
    const user = LocalWorkspace.getLocalWorkspace(TEST_USER);
    await notesRepository.save(stateWith({}), TEST_USER);
    await LocalWorkspace.getLocalWorkspace('local-user').saveCanvasScene('note', drawing('phone'));

    const repository = new CanvasRepository();
    repository.setActiveUserId(TEST_USER);
    const idsIn = async () => JSON.parse((await repository.load('note'))!.scene).elements.map((e: { id: string }) => e.id);
    expect(await idsIn()).toEqual(['phone']);
    expect((await user.getRepository().getNote('note'))?.title).toBe('Note');

    await user.saveCanvasScene('note', drawing('mine'));
    expect(await idsIn()).toEqual(['mine']);
  });
});
