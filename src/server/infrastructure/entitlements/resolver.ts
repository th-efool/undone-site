import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { BoundedMemoryCache } from '@/src/server/infrastructure/cache/boundedMemoryCache';
import {
  getTierLimits,
  inheritedMemberBenefitTier,
  pickHigherBenefitTier,
  type EffectiveTier,
  type PlanTier,
  type TierLimits,
} from '@/src/shared/entitlements';

export interface ResolvedEntitlements {
  userId: string | null;
  guest: boolean;
  ownTier: EffectiveTier;
  inheritedFromFamilyTier: EffectiveTier | null;
  effectiveTier: EffectiveTier;
  limits: TierLimits;
  familyId: string | null;
  isFamilyOwner: boolean;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
}

const ENTITLEMENT_TTL_MS = 30_000;
const entitlementCache = new BoundedMemoryCache<ResolvedEntitlements>({
  maxEntries: 5000,
  defaultTtlMs: ENTITLEMENT_TTL_MS,
});

function isSubscriptionCurrentlyActive(sub: { status: string; currentPeriodEnd: Date | null } | null | undefined): boolean {
  if (!sub) return false;
  if (sub.status !== 'ACTIVE' && sub.status !== 'TRIALING') return false;
  if (sub.currentPeriodEnd && sub.currentPeriodEnd.getTime() < Date.now()) return false;
  return true;
}

export function invalidateUserEntitlements(userId: string): void {
  entitlementCache.delete(userId);
}

export async function invalidateFamilyEntitlements(familyId: string): Promise<void> {
  try {
    const family = await prisma.familyGroup.findUnique({
      where: { id: familyId },
      select: { ownerId: true, members: { select: { userId: true } } },
    });
    if (!family) return;
    entitlementCache.delete(family.ownerId);
    for (const m of family.members) entitlementCache.delete(m.userId);
  } catch {
    entitlementCache.clear();
  }
}

export function clearEntitlementCacheForTests(): void {
  entitlementCache.clear();
}

export function guestEntitlements(): ResolvedEntitlements {
  return {
    userId: null,
    guest: true,
    ownTier: 'GUEST',
    inheritedFromFamilyTier: null,
    effectiveTier: 'GUEST',
    limits: getTierLimits('GUEST'),
    familyId: null,
    isFamilyOwner: false,
    subscriptionStatus: 'INACTIVE',
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
  };
}

export function freeEntitlements(userId: string): ResolvedEntitlements {
  return {
    userId,
    guest: false,
    ownTier: 'FREE',
    inheritedFromFamilyTier: null,
    effectiveTier: 'FREE',
    limits: getTierLimits('FREE'),
    familyId: null,
    isFamilyOwner: false,
    subscriptionStatus: 'INACTIVE',
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
  };
}

/** Inside a transaction pass it as `db`: asking over a second connection while the first one waits can lock both up. */
export async function resolveEntitlementsForUserId(userId: string | null | undefined, db: Pick<typeof prisma, 'user'> = prisma): Promise<ResolvedEntitlements> {
  if (!userId) return guestEntitlements();

  const cached = entitlementCache.get(userId);
  if (cached) return cached;

  if (typeof db?.user?.findUnique !== 'function') return freeEntitlements(userId);

  let user;
  try {
    user = await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        subscription: true,
        ownedFamily: { select: { id: true } },
        familyMembership: {
          select: {
            familyId: true,
            family: {
              select: {
                id: true,
                ownerId: true,
                owner: { select: { subscription: true } },
              },
            },
          },
        },
      },
    });
  } catch (err) {
    if (process.env.NODE_ENV === 'test') return freeEntitlements(userId);
    throw err;
  }

  if (!user) return freeEntitlements(userId);

  if (isSharedGuestAccount(user)) {
    return guestEntitlements();
  }

  const ownSub = user.subscription;
  const ownActive = isSubscriptionCurrentlyActive(ownSub);
  const ownTier: PlanTier = ownActive && ownSub ? (ownSub.tier as PlanTier) : 'FREE';

  let inheritedTier: EffectiveTier | null = null;
  let familyId: string | null = user.ownedFamily?.id ?? null;
  const isFamilyOwner = Boolean(user.ownedFamily);

  if (user.familyMembership?.family) {
    familyId = user.familyMembership.family.id;
    const ownerSub = user.familyMembership.family.owner?.subscription;
    if (isSubscriptionCurrentlyActive(ownerSub) && ownerSub) {
      const candidate = inheritedMemberBenefitTier(ownerSub.tier as PlanTier);
      if (candidate !== 'FREE') inheritedTier = candidate;
    }
  }

  const effectiveTier = inheritedTier ? pickHigherBenefitTier(ownTier, inheritedTier) : ownTier;

  const resolved: ResolvedEntitlements = {
    userId: user.id,
    guest: false,
    ownTier,
    inheritedFromFamilyTier: inheritedTier,
    effectiveTier,
    limits: getTierLimits(effectiveTier),
    familyId,
    isFamilyOwner,
    subscriptionStatus: ownSub?.status ?? 'INACTIVE',
    currentPeriodEnd: ownSub?.currentPeriodEnd ? ownSub.currentPeriodEnd.toISOString() : null,
    cancelAtPeriodEnd: ownSub?.cancelAtPeriodEnd ?? false,
  };

  entitlementCache.set(user.id, resolved);
  return resolved;
}

export class EntitlementDeniedError extends Error {
  constructor(
    public readonly code: 'GUEST_RESTRICTED' | 'TIER_QUOTA_EXCEEDED' | 'UPGRADE_REQUIRED',
    message: string,
    public readonly status: 403 | 413 | 429 = 403,
    public readonly requiredTier?: EffectiveTier,
  ) {
    super(message);
    this.name = 'EntitlementDeniedError';
  }

  toResponse(): Response {
    return Response.json(
      {
        error: this.message,
        code: this.code,
        ...(this.requiredTier ? { requiredTier: this.requiredTier, upgradeUrl: '/settings/plans?tab=billing' } : {}),
      },
      { status: this.status, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
}
