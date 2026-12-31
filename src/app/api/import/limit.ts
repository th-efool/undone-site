import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { addressOf, countTry } from '@/src/server/infrastructure/rateLimit';

/** The refusal for somebody who has had their share this hour, else null. */
export async function tooMany(request: Request, what: 'search' | 'lookup'): Promise<Response | null> {
  const user = await getUser();
  const isPersonalUser = Boolean(user && !isSharedGuestAccount(user));
  const ent = await resolveEntitlementsForUserId(isPersonalUser ? user?.id : null);
  const limit = what === 'search' ? ent.limits.youtubeSearchesPerHour : ent.limits.youtubeLookupsPerHour;
  const userId = isPersonalUser && user?.id ? user.id : null;
  const who = userId ?? addressOf(request) ?? 'anonymous-unknown';
  if (await countTry(`import-${what}`, who, limit)) return null;
  return Response.json(
    {
      error: isPersonalUser
        ? `Hourly YouTube ${what} limit (${limit}/hr) reached for your ${ent.limits.label} plan.`
        : 'Too many requests from this network. Sign in or wait an hour.',
      code: 'TIER_QUOTA_EXCEEDED',
      upgradeUrl: '/settings?tab=billing',
    },
    { status: 429, headers: { 'Cache-Control': 'no-store' } },
  );
}
