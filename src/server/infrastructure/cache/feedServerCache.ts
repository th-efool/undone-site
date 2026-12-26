import { BoundedMemoryCache } from './boundedMemoryCache';

export type CachedFeedCatalogEntry = {
  fingerprint: string;
  result: unknown;
};

export type CachedMongoVectorsEntry = {
  transcripts: any[];
  mongoChunks: any[];
  expiresAt: number;
};

/** Lessons of one season as Postgres gave them, shared by everybody who may read that season. */
export type CachedFeedSeasonEntry = {
  fingerprint: string;
  lessons: unknown[];
};

export const FEED_CATALOG_TTL_MS = 5 * 60 * 1000;
export const MONGO_VECTORS_TTL_MS = 120_000;

const globalForFeedCache = globalThis as unknown as {
  __undoneFeedCatalogCache?: BoundedMemoryCache<CachedFeedCatalogEntry>;
  __undoneFeedSeasonCache?: BoundedMemoryCache<CachedFeedSeasonEntry>;
  __undoneFeedVectorsCache?: BoundedMemoryCache<CachedMongoVectorsEntry>;
};

export function getFeedCatalogCache(): BoundedMemoryCache<CachedFeedCatalogEntry> {
  if (!globalForFeedCache.__undoneFeedCatalogCache) {
    globalForFeedCache.__undoneFeedCatalogCache = new BoundedMemoryCache<CachedFeedCatalogEntry>({
      maxEntries: 50,
      defaultTtlMs: FEED_CATALOG_TTL_MS,
    });
  }
  return globalForFeedCache.__undoneFeedCatalogCache;
}

export function getFeedSeasonCache(): BoundedMemoryCache<CachedFeedSeasonEntry> {
  return (globalForFeedCache.__undoneFeedSeasonCache ??= new BoundedMemoryCache<CachedFeedSeasonEntry>({
    maxEntries: 500,
    defaultTtlMs: FEED_CATALOG_TTL_MS,
  }));
}

export function getFeedVectorsCache(): BoundedMemoryCache<CachedMongoVectorsEntry> {
  if (!globalForFeedCache.__undoneFeedVectorsCache) {
    globalForFeedCache.__undoneFeedVectorsCache = new BoundedMemoryCache<CachedMongoVectorsEntry>({
      maxEntries: 100,
      defaultTtlMs: MONGO_VECTORS_TTL_MS,
    });
  }
  return globalForFeedCache.__undoneFeedVectorsCache;
}

export function invalidateFeedCatalogCache(userId?: string): void {
  const cache = getFeedCatalogCache();
  if (userId) {
    cache.deleteMatching((key) => key.startsWith(`${userId}|`));
  } else {
    cache.clear();
  }
}
