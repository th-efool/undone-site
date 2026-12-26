import 'server-only';
import { cache } from 'react';
import { getUser } from './getUser';
import { isSharedGuestAccount } from './guestAccount';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';

export type CreationOwnerResult =
  | { status: 'ok'; ownerId: string }
  | { status: 'signed_out' }
  /** Signed in, but the database could not confirm the account (outage, timeout). */
  | { status: 'unavailable' };

/**
 * Resolves the database user that owns new cohorts. The id may differ from the
 * session's user id (an existing account matched by email), so clients must use
 * the id this returns (GET /api/cohort-builder/intake) rather than session.user.id.
 */
export const resolveCreationOwner = cache(async function resolveCreationOwner(): Promise<CreationOwnerResult> {
  const user = await getUser();
  // Everybody shares the guest account, so what one guest makes every other guest could open.
  if (!user?.id || isSharedGuestAccount(user)) return { status: 'signed_out' };
  try {
    let owner = await prisma.user.findUnique({ where: { id: user.id }, select: { id: true } });
    if (!owner && user.email) {
      owner = await prisma.user.findUnique({ where: { email: user.email }, select: { id: true } });
      if (owner) return { status: 'ok', ownerId: owner.id };
      owner = await prisma.user.upsert({
        where: { email: user.email },
        update: {},
        create: {
          id: user.id,
          email: user.email,
          name: user.name || 'Explorer',
          username: user.email.split('@')[0],
        },
        select: { id: true },
      });
    }
    return owner?.id ? { status: 'ok', ownerId: owner.id } : { status: 'signed_out' };
  } catch (error) {
    console.warn('[getCreationOwner] Database check failed:', error);
    return { status: 'unavailable' };
  }
});

/** Back-compatible form: null for both signed-out and unavailable. Prefer `resolveCreationOwner` for new code. */
export const getCreationOwner = cache(async function getCreationOwner(): Promise<string | null> {
  const result = await resolveCreationOwner();
  return result.status === 'ok' ? result.ownerId : null;
});
