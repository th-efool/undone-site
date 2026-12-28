import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import {
  invalidateFamilyEntitlements,
  invalidateUserEntitlements,
  resolveEntitlementsForUserId,
} from '@/src/server/infrastructure/entitlements/resolver';
import {
  getStripePriceId,
  isStripeConfigured,
  stripeFormRequest,
  tierFromStripePriceId,
} from '@/src/server/infrastructure/entitlements/stripe';
import { isFamilyPlanTier, type BillingCycle, type PaidTier, type PlanTier } from '@/src/shared/entitlements';

export class BillingError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'BillingError';
  }
}

export async function getBillingStatus(userId: string) {
  const ent = await resolveEntitlementsForUserId(userId);
  return {
    ownTier: ent.ownTier,
    inheritedFromFamilyTier: ent.inheritedFromFamilyTier,
    effectiveTier: ent.effectiveTier,
    limits: ent.limits,
    subscriptionStatus: ent.subscriptionStatus,
    currentPeriodEnd: ent.currentPeriodEnd,
    cancelAtPeriodEnd: ent.cancelAtPeriodEnd,
    familyId: ent.familyId,
    isFamilyOwner: ent.isFamilyOwner,
    stripeConfigured: isStripeConfigured(),
  };
}

async function ensureFamilyGroupForOwner(userId: string, tier: PlanTier) {
  if (!isFamilyPlanTier(tier)) return null;
  const existing = await prisma.familyGroup.findUnique({ where: { ownerId: userId } });
  if (existing) return existing;
  return prisma.familyGroup.create({
    data: {
      ownerId: userId,
      name: 'Family Plan',
      maxSeats: 6,
      members: { create: { userId, role: 'OWNER' } },
    },
  });
}

export async function createCheckoutSession(
  userId: string,
  tier: PaidTier,
  cycle: BillingCycle,
  originUrl: string,
): Promise<{ url: string; mode: 'stripe' | 'sandbox' }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, subscription: true },
  });
  if (!user) throw new BillingError('Account not found.', 404);

  if (!isStripeConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      throw new BillingError('Billing is not configured on this server.', 503);
    }
    const periodEnd = new Date(Date.now() + (cycle === 'yearly' ? 365 : 30) * 86_400_000);
    await prisma.subscription.upsert({
      where: { userId },
      create: {
        userId,
        tier,
        status: 'ACTIVE',
        billingCycle: cycle,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
      },
      update: {
        tier,
        status: 'ACTIVE',
        billingCycle: cycle,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
      },
    });
    const fam = await ensureFamilyGroupForOwner(userId, tier);
    invalidateUserEntitlements(userId);
    if (fam) await invalidateFamilyEntitlements(fam.id);
    return { url: `${originUrl}/settings/plans?tab=billing&checkout=sandbox_success`, mode: 'sandbox' };
  }

  const priceId = getStripePriceId(tier, cycle);
  if (!priceId) throw new BillingError(`Stripe price is not configured for ${tier} (${cycle}).`, 503);

  const params: Record<string, string> = {
    mode: 'subscription',
    'line_items[0][price]': priceId,
    'line_items[0][quantity]': '1',
    success_url: `${originUrl}/settings/plans?tab=billing&checkout=success`,
    cancel_url: `${originUrl}/settings/plans?tab=billing&checkout=canceled`,
    client_reference_id: userId,
    'metadata[userId]': userId,
    'metadata[tier]': tier,
    'metadata[cycle]': cycle,
  };
  if (user.subscription?.stripeCustomerId) {
    params.customer = user.subscription.stripeCustomerId;
  } else if (user.email) {
    params.customer_email = user.email;
  }

  const session = await stripeFormRequest<{ url?: string }>('/checkout/sessions', params);
  if (!session.url) throw new BillingError('Stripe did not return a checkout URL.', 502);
  return { url: session.url, mode: 'stripe' };
}

export async function createPortalSession(userId: string, originUrl: string): Promise<{ url: string; mode: 'stripe' | 'sandbox' }> {
  const sub = await prisma.subscription.findUnique({ where: { userId } });
  if (!isStripeConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      throw new BillingError('Billing portal is unavailable.', 503);
    }
    return { url: `${originUrl}/settings/plans?tab=billing`, mode: 'sandbox' };
  }
  if (!sub?.stripeCustomerId) {
    throw new BillingError('No active billing customer found for this account.', 400);
  }
  const portal = await stripeFormRequest<{ url?: string }>('/billing_portal/sessions', {
    customer: sub.stripeCustomerId,
    return_url: `${originUrl}/settings/plans?tab=billing`,
  });
  if (!portal.url) throw new BillingError('Could not open billing portal.', 502);
  return { url: portal.url, mode: 'stripe' };
}

function mapStripeStatus(status: string | undefined): 'ACTIVE' | 'TRIALING' | 'PAST_DUE' | 'CANCELED' | 'INACTIVE' {
  switch (status) {
    case 'active':
      return 'ACTIVE';
    case 'trialing':
      return 'TRIALING';
    case 'past_due':
      return 'PAST_DUE';
    case 'canceled':
    case 'unpaid':
      return 'CANCELED';
    default:
      return 'INACTIVE';
  }
}

export async function handleStripeWebhookEvent(event: { type: string; data?: { object?: Record<string, unknown> } }): Promise<void> {
  const obj = event.data?.object ?? {};

  if (event.type === 'checkout.session.completed') {
    const metadata = (obj.metadata as Record<string, string> | undefined) ?? {};
    const userId = metadata.userId || (typeof obj.client_reference_id === 'string' ? obj.client_reference_id : '');
    const tier = (metadata.tier as PaidTier | undefined) ?? 'PRO';
    const cycle = (metadata.cycle as BillingCycle | undefined) ?? 'monthly';
    if (!userId) return;

    await prisma.subscription.upsert({
      where: { userId },
      create: {
        userId,
        tier,
        status: 'ACTIVE',
        billingCycle: cycle,
        stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : null,
        stripeSubscriptionId: typeof obj.subscription === 'string' ? obj.subscription : null,
        currentPeriodEnd: new Date(Date.now() + (cycle === 'yearly' ? 365 : 30) * 86_400_000),
      },
      update: {
        tier,
        status: 'ACTIVE',
        billingCycle: cycle,
        stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : undefined,
        stripeSubscriptionId: typeof obj.subscription === 'string' ? obj.subscription : undefined,
      },
    });
    const fam = await ensureFamilyGroupForOwner(userId, tier);
    invalidateUserEntitlements(userId);
    if (fam) await invalidateFamilyEntitlements(fam.id);
    return;
  }

  if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    const stripeSubId = typeof obj.id === 'string' ? obj.id : '';
    if (!stripeSubId) return;
    const subRow = await prisma.subscription.findUnique({ where: { stripeSubscriptionId: stripeSubId } });
    if (!subRow) return;

    const items = (obj.items as { data?: Array<{ price?: { id?: string } }> } | undefined)?.data ?? [];
    const priceId = items[0]?.price?.id;
    const matched = priceId ? tierFromStripePriceId(priceId) : null;
    const nextStatus = event.type === 'customer.subscription.deleted' ? 'CANCELED' : mapStripeStatus(typeof obj.status === 'string' ? obj.status : undefined);
    const periodEndSec = typeof obj.current_period_end === 'number' ? obj.current_period_end : null;

    await prisma.subscription.update({
      where: { id: subRow.id },
      data: {
        status: nextStatus,
        tier: nextStatus === 'CANCELED' ? 'FREE' : (matched?.tier ?? subRow.tier),
        billingCycle: matched?.cycle ?? subRow.billingCycle,
        cancelAtPeriodEnd: Boolean(obj.cancel_at_period_end),
        ...(periodEndSec ? { currentPeriodEnd: new Date(periodEndSec * 1000) } : {}),
      },
    });
    if (matched?.tier && nextStatus === 'ACTIVE') {
      await ensureFamilyGroupForOwner(subRow.userId, matched.tier);
    }
    invalidateUserEntitlements(subRow.userId);
    const fam = await prisma.familyGroup.findUnique({ where: { ownerId: subRow.userId }, select: { id: true } });
    if (fam) await invalidateFamilyEntitlements(fam.id);
  }
}
