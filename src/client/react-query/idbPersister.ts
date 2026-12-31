import { dehydrate, hydrate, type DehydratedState, type QueryClient } from '@tanstack/react-query';

export const PERSIST_SCHEMA_VERSION = 1;
export const DEFAULT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const DB_NAME = 'undone_rq_cache_v1';
const STORE_NAME = 'snapshots';

const SAFE_PREFIXES = new Set([
  'explore',
  'home',
  'studyroom',
  'cohort',
  'user',
  'social-pulse',
  'social',
]);

const UNSAFE_SEGMENTS = new Set(['auth', 'session', 'token', 'realtime', 'collab']);

export interface PersistedSnapshot {
  version: number;
  savedAt: number;
  state: DehydratedState;
}

export interface SnapshotStore {
  get(key: string): Promise<PersistedSnapshot | null>;
  set(key: string, value: PersistedSnapshot): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
}

/** Allowlists only safe read-only query key prefixes for local persistence. */
export function isPersistableQueryKey(queryKey: readonly unknown[]): boolean {
  if (!Array.isArray(queryKey) || queryKey.length === 0) return false;
  const head = queryKey[0];
  if (typeof head !== 'string' || !SAFE_PREFIXES.has(head)) return false;
  return !queryKey.some((part) => typeof part === 'string' && UNSAFE_SEGMENTS.has(part));
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

const idbStore: SnapshotStore = {
  async get(key) {
    const db = await openDatabase();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve((req.result as PersistedSnapshot | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  },

  async set(key, value) {
    const db = await openDatabase();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const req = tx.objectStore(STORE_NAME).put(value, key);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  },

  async delete(key) {
    const db = await openDatabase();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const req = tx.objectStore(STORE_NAME).delete(key);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  },

  async clear() {
    const db = await openDatabase();
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const req = tx.objectStore(STORE_NAME).clear();
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  },
};

export async function restoreQueryCache(
  queryClient: QueryClient,
  scopeKey: string,
  maxAgeMs = DEFAULT_MAX_AGE_MS,
  store: SnapshotStore = idbStore,
  shouldApply?: () => boolean,
): Promise<boolean> {
  const snapshot = await store.get(scopeKey);
  if (!snapshot) return false;
  if (snapshot.version !== PERSIST_SCHEMA_VERSION) {
    await store.delete(scopeKey);
    return false;
  }
  if (typeof snapshot.savedAt !== 'number' || Date.now() - snapshot.savedAt > maxAgeMs) {
    await store.delete(scopeKey);
    return false;
  }
  if (!snapshot.state) return false;
  if (shouldApply && !shouldApply()) return false;

  hydrate(queryClient, snapshot.state);
  return true;
}

export async function persistQueryCache(
  queryClient: QueryClient,
  scopeKey: string,
  store: SnapshotStore = idbStore,
): Promise<void> {
  const state = dehydrate(queryClient, {
    shouldDehydrateQuery: (query) =>
      query.state.status === 'success' && isPersistableQueryKey(query.queryKey),
  });

  if (state.queries.length === 0) return;

  await store.set(scopeKey, {
    version: PERSIST_SCHEMA_VERSION,
    savedAt: Date.now(),
    state,
  });
}

export async function clearPersistedQueryCache(
  scopeKey?: string,
  store: SnapshotStore = idbStore,
): Promise<void> {
  if (scopeKey) {
    await store.delete(scopeKey);
  } else {
    await store.clear();
  }
}

export function attachQueryCachePersistence(
  queryClient: QueryClient,
  scopeKey: string,
  debounceMs = 1500,
  store: SnapshotStore = idbStore,
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const flush = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (!disposed) {
      void persistQueryCache(queryClient, scopeKey, store);
    }
  };

  const schedulePersist = () => {
    if (disposed || timer) return;
    timer = setTimeout(() => {
      timer = null;
      if (!disposed) {
        void persistQueryCache(queryClient, scopeKey, store);
      }
    }, debounceMs);
  };

  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (
      event.type === 'updated' &&
      event.action.type === 'success' &&
      isPersistableQueryKey(event.query.queryKey)
    ) {
      schedulePersist();
    }
  });

  const onPageHide = () => flush();
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', onPageHide);
  }

  return () => {
    disposed = true;
    unsubscribe();
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', onPageHide);
    }
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };
}
