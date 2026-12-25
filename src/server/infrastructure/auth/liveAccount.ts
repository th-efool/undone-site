import type { JWT } from 'next-auth/jwt';
import { getGuestAccount, SHARED_GUEST_EMAILS } from './guestAccount';

type Users = Parameters<typeof getGuestAccount>[1] & {
  findUnique(args: { where: { id: string }; select: { id: true } }): Promise<{ id: string } | null>;
};

/** Accounts already seen in this process, so a signed-in visitor costs one small read and not one per request. */
const seen = new Set<string>();
const MOST_SEEN = 5_000;

/**
 * A sign-in outlives its account when the database is replaced or the account is deleted. The shared guest then moves to
 * today's guest account; anybody else is signed out. If the database does not answer, the sign-in is left as it is.
 */
export async function withLiveAccount(token: JWT, users: Users): Promise<JWT | null> {
  const id = token.sub;
  if (!id || seen.has(id)) return token;
  try {
    if (await users.findUnique({ where: { id }, select: { id: true } })) {
      if (seen.size >= MOST_SEEN) seen.clear();
      seen.add(id);
      return token;
    }
    if (!(SHARED_GUEST_EMAILS as readonly unknown[]).includes(token.email)) return null;
    const guest = await getGuestAccount(token.email, users);
    return guest && { ...token, sub: guest.id, name: guest.name, username: guest.username ?? 'guest' };
  } catch {
    return token;
  }
}
