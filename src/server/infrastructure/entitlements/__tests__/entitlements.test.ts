import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import {
  TIER_LIMITS,
  inheritedMemberBenefitTier,
  pickHigherBenefitTier,
} from '@/src/shared/entitlements';
import { verifyStripeWebhookSignature } from '../stripe';

const mockFindUnique = vi.fn();
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({
  prisma: {
    user: { findUnique: (...args: unknown[]) => mockFindUnique(...args) },
    familyGroup: { findUnique: vi.fn().mockResolvedValue(null) },
  },
}));

import {
  clearEntitlementCacheForTests,
  invalidateUserEntitlements,
  resolveEntitlementsForUserId,
} from '../resolver';

describe('entitlements tiers & resolver', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearEntitlementCacheForTests();
  });

  it('orders tier benefits accurately and inherits Pro/Elite from Pro+/Elite+ families', () => {
    expect(inheritedMemberBenefitTier('PRO_PLUS')).toBe('PRO');
    expect(inheritedMemberBenefitTier('ELITE_PLUS')).toBe('ELITE');
    expect(inheritedMemberBenefitTier('PRO')).toBe('FREE');
    expect(pickHigherBenefitTier('FREE', 'PRO')).toBe('PRO');
    expect(pickHigherBenefitTier('PRO', 'ELITE')).toBe('ELITE');
    expect(TIER_LIMITS.PRO_PLUS.maxFamilySeats).toBe(6);
    expect(TIER_LIMITS.ELITE_PLUS.mcpHostedHttpAllowed).toBe(true);
    expect(TIER_LIMITS.PRO.mcpHostedHttpAllowed).toBe(false);
  });

  it('treats null and shared guest accounts as GUEST with zero cloud quotas', async () => {
    const anon = await resolveEntitlementsForUserId(null);
    expect(anon.effectiveTier).toBe('GUEST');
    expect(anon.limits.cohortIntakesPer30Days).toBe(0);

    mockFindUnique.mockResolvedValueOnce({
      id: 'u_guest',
      email: 'guest@undone.com',
      subscription: null,
      ownedFamily: null,
      familyMembership: null,
    });
    const guest = await resolveEntitlementsForUserId('u_guest');
    expect(guest.effectiveTier).toBe('GUEST');
    expect(guest.guest).toBe(true);
  });

  it('inherits ELITE benefits from an active ELITE_PLUS family owner and revokes on invalidation', async () => {
    mockFindUnique.mockResolvedValueOnce({
      id: 'u_member',
      email: 'member@undone.dev',
      subscription: null,
      ownedFamily: null,
      familyMembership: {
        familyId: 'fam_1',
        family: {
          id: 'fam_1',
          ownerId: 'u_owner',
          owner: {
            subscription: {
              tier: 'ELITE_PLUS',
              status: 'ACTIVE',
              currentPeriodEnd: new Date(Date.now() + 86_400_000),
            },
          },
        },
      },
    });

    const first = await resolveEntitlementsForUserId('u_member');
    expect(first.ownTier).toBe('FREE');
    expect(first.inheritedFromFamilyTier).toBe('ELITE');
    expect(first.effectiveTier).toBe('ELITE');
    expect(first.limits.mcpHostedHttpAllowed).toBe(true);

    // Cached read avoids DB hit
    const cached = await resolveEntitlementsForUserId('u_member');
    expect(cached.effectiveTier).toBe('ELITE');
    expect(mockFindUnique).toHaveBeenCalledTimes(1);

    // Invalidate drops back to FREE when removed from family
    invalidateUserEntitlements('u_member');
    mockFindUnique.mockResolvedValueOnce({
      id: 'u_member',
      email: 'member@undone.dev',
      subscription: null,
      ownedFamily: null,
      familyMembership: null,
    });
    const afterLeave = await resolveEntitlementsForUserId('u_member');
    expect(afterLeave.effectiveTier).toBe('FREE');
    expect(afterLeave.limits.mcpCloudAllowed).toBe(false);
  });

  it('verifies Stripe HMAC-SHA256 webhook signatures cleanly', () => {
    const secret = 'whsec_test_123';
    const payload = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
    const ts = 1_750_000_000;
    const sig = createHmac('sha256', secret).update(`${ts}.${payload}`).digest('hex');

    expect(verifyStripeWebhookSignature(payload, `t=${ts},v1=${sig}`, secret, ts + 5)).toBe(true);
    expect(verifyStripeWebhookSignature(payload, `t=${ts},v1=deadbeef`, secret, ts + 5)).toBe(false);
    expect(verifyStripeWebhookSignature(payload, `t=${ts},v1=${sig}`, secret, ts + 400)).toBe(false);
  });
});
