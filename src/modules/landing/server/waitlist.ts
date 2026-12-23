import 'server-only';
import { createHash } from 'node:crypto';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { CONSENT, type Signup } from '../shared/waitlist';

/** Generous, because a whole campus can share one address. */
const PER_HOUR = 60;

/** Counts this visit in one statement, so two at once cannot both slip through. */
export async function mayJoin(ip: string): Promise<boolean> {
  const key = `waitlist:${createHash('sha256').update(ip).digest('hex').slice(0, 32)}`;
  const [row] = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO rate_limit_buckets AS b (key, count, "expiresAt") VALUES (${key}, 1, (now() AT TIME ZONE 'UTC') + interval '1 hour')
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN b."expiresAt" <= (now() AT TIME ZONE 'UTC') THEN 1 ELSE b.count + 1 END,
      "expiresAt" = CASE WHEN b."expiresAt" <= (now() AT TIME ZONE 'UTC') THEN excluded."expiresAt" ELSE b."expiresAt" END
    RETURNING count`;
  return row.count <= PER_HOUR;
}

/** Signing up twice is fine. A new number for a known email is a new row: a stranger can never replace someone's number. */
export async function join(signup: Signup): Promise<void> {
  await prisma.waitlistSignup.createMany({ data: [{ ...signup, consent: CONSENT.version }], skipDuplicates: true });
}
