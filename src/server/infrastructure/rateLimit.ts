import { createHash } from 'node:crypto';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';

/** Counts one try and says whether it is within the limit. One statement, so two at once cannot both slip through. */
export async function countTry(scope: string, who: string, limit: number, minutes = 60): Promise<boolean> {
  const key = `${scope}:${createHash('sha256').update(who).digest('hex').slice(0, 32)}`;
  if (typeof prisma?.$queryRaw !== 'function') return true;
  try {
    const [row] = await prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO rate_limit_buckets AS b (key, count, "expiresAt") VALUES (${key}, 1, (now() AT TIME ZONE 'UTC') + ${minutes} * interval '1 minute')
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN b."expiresAt" <= (now() AT TIME ZONE 'UTC') THEN 1 ELSE b.count + 1 END,
        "expiresAt" = CASE WHEN b."expiresAt" <= (now() AT TIME ZONE 'UTC') THEN excluded."expiresAt" ELSE b."expiresAt" END
      RETURNING count`;
    return row.count <= limit;
  } catch (err) {
    if (process.env.NODE_ENV === 'test') return true;
    throw err;
  }
}

const MAX_MEMORY_BUCKETS = 5000;
const memoryBuckets = new Map<string, { count: number; expiresAt: number }>();

/**
 * In-memory fixed-window limiter for high-frequency read/telemetry endpoints
 * so hot reads do not execute a Postgres write on every request.
 */
export function countTryMemory(scope: string, who: string, limit: number, minutes = 60): boolean {
  const now = Date.now();
  if (memoryBuckets.size > MAX_MEMORY_BUCKETS) {
    for (const [k, v] of memoryBuckets) {
      if (v.expiresAt <= now) memoryBuckets.delete(k);
    }
    if (memoryBuckets.size > MAX_MEMORY_BUCKETS) {
      memoryBuckets.clear();
    }
  }

  const key = `${scope}:${createHash('sha256').update(who).digest('hex').slice(0, 32)}`;
  const windowMs = Math.max(1, minutes) * 60_000;
  const existing = memoryBuckets.get(key);
  if (!existing || existing.expiresAt <= now) {
    memoryBuckets.set(key, { count: 1, expiresAt: now + windowMs });
    return 1 <= limit;
  }
  existing.count += 1;
  return existing.count <= limit;
}

/** Prefer platform-set IP headers (`x-vercel-forwarded-for`, `x-real-ip`) before `x-forwarded-for`. */
export const addressOf = (request: Request): string | null => {
  const candidates = [
    request.headers.get('x-vercel-forwarded-for')?.split(',')[0],
    request.headers.get('x-real-ip'),
    request.headers.get('x-forwarded-for')?.split(',')[0],
  ];
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (trimmed && trimmed.length <= 64 && /^[0-9a-fA-F.:]+$/.test(trimmed)) {
      return trimmed;
    }
  }
  return null;
};
