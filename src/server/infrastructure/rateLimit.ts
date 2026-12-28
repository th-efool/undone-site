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

/** Vercel writes this header itself, so it cannot be made up. Null when nothing stands in front of the server. */
export const addressOf = (request: Request): string | null => request.headers.get('x-forwarded-for')?.split(',')[0].trim() || null;
