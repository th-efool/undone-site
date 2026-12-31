import type { JWT } from 'next-auth/jwt';
import { getGuestAccount, SHARED_GUEST_EMAILS } from './guestAccount';

type Users = Parameters<typeof getGuestAccount>[1] & {
  findUnique(args: { where: { id: string }; select: { id: true } }): Promise<{ id: string } | null>;
};

/** Accounts recently verified in this process with a short TTL so deleted accounts are evicted promptly. */
const seen = new Map<string, number>();
const MOST_SEEN = 5_000;
const SEEN_TTL_MS = 120_000;

/**
 * A sign-in outlives its account when the database is replaced or the account is deleted. The shared guest then moves to
 * today's guest account; anybody else is signed out. If the database does not answer, the sign-in is left as it is.
 */
export async function withLiveAccount(token: JWT, users: Users): Promise<JWT | null> {
  const id = token.sub;
  if (!id) return token;
  const now = Date.now();
  const expiresAt = seen.get(id);
  if (expiresAt !== undefined && expiresAt > now) return token;
  if (expiresAt !== undefined) seen.delete(id);
  try {
    if (await users.findUnique({ where: { id }, select: { id: true } })) {
      if (seen.size >= MOST_SEEN) {
        for (const [k, exp] of seen) {
          if (exp <= now) seen.delete(k);
        }
        if (seen.size >= MOST_SEEN) {
          const oldest = seen.keys().next().value;
          if (oldest !== undefined) seen.delete(oldest);
        }
      }
      seen.set(id, now + SEEN_TTL_MS);
      return token;
    }
    if (!(SHARED_GUEST_EMAILS as readonly unknown[]).includes(token.email)) return null;
    const guest = await getGuestAccount(token.email, users);
    return guest && { ...token, sub: guest.id, name: guest.name, username: guest.username ?? 'guest' };
  } catch {
    return token;
  }
}
