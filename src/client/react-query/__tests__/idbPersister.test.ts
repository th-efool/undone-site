import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import {
  attachQueryCachePersistence,
  clearPersistedQueryCache,
  isPersistableQueryKey,
  PERSIST_SCHEMA_VERSION,
  persistQueryCache,
  restoreQueryCache,
  type PersistedSnapshot,
  type SnapshotStore,
} from '../idbPersister';

function createMemoryStore(): SnapshotStore {
  const map = new Map<string, PersistedSnapshot>();
  return {
    async get(key) {
      return map.get(key) ?? null;
    },
    async set(key, value) {
      map.set(key, value);
    },
    async delete(key) {
      map.delete(key);
    },
    async clear() {
      map.clear();
    },
  };
}

describe('idbPersister', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('allowlists only safe read-only prefixes and rejects sensitive keys', () => {
    expect(isPersistableQueryKey(['explore', 'catalog'])).toBe(true);
    expect(isPersistableQueryKey(['home', 'user-1'])).toBe(true);
    expect(isPersistableQueryKey(['studyroom', 'open'])).toBe(true);
    expect(isPersistableQueryKey(['social-pulse'])).toBe(true);

    expect(isPersistableQueryKey([])).toBe(false);
    expect(isPersistableQueryKey(['auth', 'session'])).toBe(false);
    expect(isPersistableQueryKey(['user', 'token'])).toBe(false);
    expect(isPersistableQueryKey(['realtime', 'room'])).toBe(false);
    expect(isPersistableQueryKey(['unknown', 'key'])).toBe(false);
  });

  it('persists and restores safe queries across QueryClient instances', async () => {
    const store = createMemoryStore();
    const writer = new QueryClient();
    writer.setQueryData(['explore', 'catalog'], { items: ['a', 'b'] });
    writer.setQueryData(['auth', 'secret'], { token: 'should-not-persist' });

    await persistQueryCache(writer, 'user:42', store);

    const reader = new QueryClient();
    const restored = await restoreQueryCache(reader, 'user:42', 60_000, store);
    expect(restored).toBe(true);
    expect(reader.getQueryData(['explore', 'catalog'])).toEqual({ items: ['a', 'b'] });
    expect(reader.getQueryData(['auth', 'secret'])).toBeUndefined();
  });

  it('ignores and deletes expired or version-mismatched snapshots', async () => {
    const store = createMemoryStore();
    await store.set('anon', {
      version: PERSIST_SCHEMA_VERSION + 1,
      savedAt: Date.now(),
      state: { mutations: [], queries: [] },
    });

    const client = new QueryClient();
    expect(await restoreQueryCache(client, 'anon', 60_000, store)).toBe(false);
    expect(await store.get('anon')).toBeNull();

    await store.set('anon', {
      version: PERSIST_SCHEMA_VERSION,
      savedAt: Date.now() - 120_000,
      state: { mutations: [], queries: [] },
    });
    expect(await restoreQueryCache(client, 'anon', 60_000, store)).toBe(false);
    expect(await store.get('anon')).toBeNull();
  });

  it('debounces persistence on query success and supports clearing', async () => {
    vi.useFakeTimers();
    const store = createMemoryStore();
    const client = new QueryClient();
    const detach = attachQueryCachePersistence(client, 'user:7', 500, store);

    client.setQueryData(['home', 'events'], [{ id: 1 }]);
    expect(await store.get('user:7')).toBeNull();

    await vi.advanceTimersByTimeAsync(500);
    const saved = await store.get('user:7');
    expect(saved?.state.queries.length).toBe(1);

    detach();
    await clearPersistedQueryCache('user:7', store);
    expect(await store.get('user:7')).toBeNull();
  });
});
