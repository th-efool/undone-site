// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NoteRecord } from '@/src/modules/notes/shared/personal-workspace/contracts';
import { classifyCloudError, CloudSyncError, type CloudProviderId } from '@/src/modules/notes/shared/personal-workspace/cloudProviders';
import { LocalWorkspace } from '../../local/facade';
import { paced } from '../../sync/paced';
import { Keeper } from '../cloudSaves';
import { syncWorkspaceWithCloud } from '../cloudSyncRunner';
import type { CloudStorageAdapter } from '../types';

const MANIFEST = 'undone/manifest.json';

class Store {
  files = new Map<string, Uint8Array>();
  calls: string[] = [];
  /** Runs before a file is written, for what another device does meanwhile. */
  before: ((path: string) => void | Promise<void>) | null = null;
  constructor(private provider: CloudProviderId = 'local_folder') {}
  adapter(): CloudStorageAdapter {
    const text = (path: string) => (this.files.has(path) ? new TextDecoder().decode(this.files.get(path)) : null);
    const log = (what: string) => void this.calls.push(what);
    return {
      provider: this.provider, displayName: 'Store',
      checkQuota: async () => (log('space'), { usedBytes: 1, limitBytes: null, percentUsed: null, checkedAt: '', status: 'unknown' }),
      readText: async (path) => (log(`read ${path}`), text(path)),
      readBytes: async (path) => (log(`read ${path}`), this.files.get(path) ?? null),
      writeText: async (path, content) => {
        const act = this.before; this.before = null; await act?.(path);
        log(`write ${path}`); this.files.set(path, new TextEncoder().encode(content));
      },
      writeBytes: async (path, bytes) => { log(`write ${path}`); this.files.set(path, bytes); },
      deleteFile: async (path) => { log(`delete ${path}`); this.files.delete(path); },
      listFiles: async () => [...this.files.keys()].map((path) => ({ path })),
    };
  }
}

const note = (id: string, text: string, at = 1): NoteRecord => ({
  id, notebookId: 'nb', title: text, contentType: 'markdown', markdownData: { markdown: '' },
  favorite: false, archived: false, order: 0, tags: [],
  createdAt: '2027-01-01T00:00:00.000Z', updatedAt: `2027-01-01T00:00:0${at}.000Z`,
} as unknown as NoteRecord);

let n = 0;
async function device() {
  const id = `person-${++n}`;
  const workspace = LocalWorkspace.getLocalWorkspace(id);
  await workspace.open({ userId: id });
  const repo = workspace.getRepository();
  const put = (record: NoteRecord) => repo.applyCloudChanges([]).then(async () => {
    const was = (await repo.getSyncSnapshot()).notes.find((one) => one.id === record.id);
    const { canonicalJsonStringify, computeSha256 } = await import('@/src/modules/notes/shared/personal-workspace/serialization');
    await repo.applyCloudChanges([{ entityType: 'note', id: record.id, was: was ? computeSha256(canonicalJsonStringify(was)) : null, record }]);
  });
  const texts = async () => Object.fromEntries((await repo.getSyncSnapshot()).notes.map((one) => [one.id, one.title]));
  return { workspace, repo, put, texts };
}

beforeEach(() => LocalWorkspace.resetAllInstances());
afterEach(() => vi.useRealTimers());

describe('two devices and one folder', () => {
  async function pair() {
    const store = new Store();
    const [a, b] = [await device(), await device()];
    const sync = (who: typeof a) => syncWorkspaceWithCloud(who.workspace, store.adapter());
    await a.put(note('one', 'first'));
    await a.put(note('two', 'second'));
    expect(await sync(a)).toMatchObject({ ok: true, uploadedCount: 2 });
    expect(await sync(b)).toMatchObject({ ok: true, downloadedCount: 2 });
    return { store, a, b, sync };
  }

  it('carries edits and deletions both ways', async () => {
    const { a, b, sync, store } = await pair();
    await b.put(note('one', 'changed on b', 2));
    await a.repo.deleteEntityAtomic('note', 'two');
    await sync(b);
    await sync(a);
    expect(await a.texts()).toEqual({ one: 'changed on b' });
    expect(store.files.has('undone/notes/two.json')).toBe(false);
    await sync(b);
    expect(await b.texts()).toEqual({ one: 'changed on b' });
    expect(await a.repo.listConflicts()).toEqual([]);
  });

  it('keeps an edit when the other device deleted the note', async () => {
    const { a, b, sync } = await pair();
    await a.repo.deleteEntityAtomic('note', 'two');
    await sync(a);
    await b.put(note('two', 'still working on it', 2));
    await sync(b);
    await sync(a);
    expect((await a.texts()).two).toBe('still working on it');
  });

  it('keeps both versions when both changed one note', async () => {
    const { a, b, sync } = await pair();
    await a.put(note('one', 'from a', 2));
    await b.put(note('one', 'from b', 3));
    await sync(a);
    await sync(b);
    const [conflict] = await b.repo.listConflicts();
    expect(conflict).toMatchObject({ entityId: 'one', localVersion: { title: 'from b' }, remoteVersion: { title: 'from a' } });
  });

  it('never takes missing for deleted', async () => {
    const { a, sync, store } = await pair();
    const manifest = JSON.parse(new TextDecoder().decode(store.files.get(MANIFEST)));
    delete manifest.notes.one;
    store.files.set(MANIFEST, new TextEncoder().encode(JSON.stringify(manifest)));
    await sync(a);
    expect(Object.keys(await a.texts()).sort()).toEqual(['one', 'two']);
    expect(JSON.parse(new TextDecoder().decode(store.files.get(MANIFEST))).notes.one).toBeTruthy();
  });

  it('gives an emptied device its notes back, and knows another folder when it sees one', async () => {
    const { a, b, sync } = await pair();
    const other = new Store();
    await syncWorkspaceWithCloud(a.workspace, other.adapter());
    expect(Object.keys(await a.texts())).toHaveLength(2);
    expect(other.files.has('undone/notes/one.json')).toBe(true);
    const snapshot = await b.repo.getSyncSnapshot();
    const { canonicalJsonStringify, computeSha256 } = await import('@/src/modules/notes/shared/personal-workspace/serialization');
    await b.repo.applyCloudChanges(snapshot.notes.map((one) => ({ entityType: 'note', id: one.id, was: computeSha256(canonicalJsonStringify(one)), record: null })));
    await sync(b);
    expect(Object.keys(await b.texts())).toHaveLength(2);
  });

  it('waits for a file that has not arrived yet', async () => {
    const { a, b, sync, store } = await pair();
    const old = store.files.get('undone/notes/one.json')!;
    await a.put(note('one', 'new', 2));
    await sync(a);
    const arrived = store.files.get('undone/notes/one.json')!;
    store.files.set('undone/notes/one.json', old);
    expect(await sync(b)).toMatchObject({ ok: true, unsettled: true });
    expect((await b.texts()).one).toBe('first');
    store.files.set('undone/notes/one.json', arrived);
    await sync(b);
    expect((await b.texts()).one).toBe('new');
  });

  it('does not write over what another device saved meanwhile', async () => {
    const { a, b, sync, store } = await pair();
    await a.put(note('three', 'from a'));
    await b.put(note('four', 'from b'));
    store.before = async () => void (await sync(b));
    expect(await sync(a)).toMatchObject({ ok: true });
    expect(Object.keys(await a.texts()).sort()).toEqual(['four', 'one', 'three', 'two']);
    await sync(b);
    expect(Object.keys(await b.texts()).sort()).toEqual(['four', 'one', 'three', 'two']);
  });
});

describe('by itself', () => {
  it('saves soon after a change, in one go, and asks nothing when nothing changed', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'], shouldAdvanceTime: true });
    const store = new Store();
    const { workspace, put } = await device();
    const keeper = new Keeper(workspace, store.adapter(), 'Notes', () => {});
    await keeper.again();
    store.calls.length = 0;
    await put(note('one', 'a'));
    keeper.changed();
    await put(note('one', 'ab', 2));
    keeper.changed();
    await vi.advanceTimersByTimeAsync(1_200);
    expect(store.calls.filter((call) => call === 'write undone/notes/one.json')).toHaveLength(1);
    expect(keeper.state.phase).toBe('saved');
    store.calls.length = 0;
    keeper.changed();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(store.calls).toEqual([]);
    keeper.stop();
  });

  it('waits as long as the service asks, and stops when only the person can help', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'], shouldAdvanceTime: true });
    const store = new Store('google_drive');
    const adapter = store.adapter();
    let error = classifyCloudError({ provider: 'google_drive', status: 429, retryAfterHeader: '120' });
    const read = adapter.readText;
    let broken = true;
    const tries = vi.fn();
    adapter.readText = async (path) => { tries(); if (broken) throw new CloudSyncError(error); return read(path); };
    const { workspace, put } = await device();
    const keeper = new Keeper(workspace, adapter, 'Google Drive', () => {});
    await keeper.again();
    expect(keeper.state).toMatchObject({ phase: 'retrying', error: { code: 'rate_limited' } });
    await put(note('one', 'a'));
    keeper.changed();
    await vi.advanceTimersByTimeAsync(110_000);
    expect(tries).toHaveBeenCalledTimes(1);
    error = classifyCloudError({ provider: 'google_drive', status: 401, rawCode: 'invalid_grant' });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(keeper.state.phase).toBe('blocked');
    const until = tries.mock.calls.length;
    keeper.changed();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(tries).toHaveBeenCalledTimes(until);
    broken = false;
    await keeper.again();
    expect(keeper.state.phase).toBe('saved');
    keeper.stop();
  });

  it('groups changes, but never lets one wait too long or two rounds come too close', async () => {
    vi.useFakeTimers();
    const at: number[] = [];
    const began = Date.now();
    const round = paced({ pause: 8_000, most: 45_000, gap: 15_000 }, async () => void at.push(Math.round((Date.now() - began) / 1000)));
    for (let s = 0; s < 100; s++) { round.changed(); await vi.advanceTimersByTimeAsync(1_000); }
    await vi.advanceTimersByTimeAsync(60_000);
    expect(at).toEqual([45, 90, 107]);
    round.stop();
  });
});
