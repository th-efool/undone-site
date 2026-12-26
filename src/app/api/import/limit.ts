import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { addressOf, countTry } from '@/src/server/infrastructure/rateLimit';

/** Per hour, by account, or by address for visitors and guests. A search costs a hundred times what a lookup does. */
const LIMITS = { search: 40, lookup: 300 };

/** The refusal for somebody who has had their share this hour, else null. */
export async function tooMany(request: Request, what: keyof typeof LIMITS): Promise<Response | null> {
  const user = await getUser();
  const who = user && !isSharedGuestAccount(user) ? user.id : addressOf(request);
  if (!who || await countTry(`import-${what}`, who, LIMITS[what])) return null;
  return Response.json({ error: 'That was a lot at once. Give it an hour.' }, { status: 429, headers: { 'Cache-Control': 'no-store' } });
}
