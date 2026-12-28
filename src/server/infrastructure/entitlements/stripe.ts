import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { BillingCycle, PaidTier } from '@/src/shared/entitlements';

const PRICE_ENV_MAP: Record<PaidTier, Record<BillingCycle, string>> = {
  PRO: { monthly: 'STRIPE_PRICE_PRO_MONTHLY', yearly: 'STRIPE_PRICE_PRO_YEARLY' },
  PRO_PLUS: { monthly: 'STRIPE_PRICE_PRO_PLUS_MONTHLY', yearly: 'STRIPE_PRICE_PRO_PLUS_YEARLY' },
  ELITE: { monthly: 'STRIPE_PRICE_ELITE_MONTHLY', yearly: 'STRIPE_PRICE_ELITE_YEARLY' },
  ELITE_PLUS: { monthly: 'STRIPE_PRICE_ELITE_PLUS_MONTHLY', yearly: 'STRIPE_PRICE_ELITE_PLUS_YEARLY' },
};

export function isStripeConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_SECRET_KEY.trim().length > 0);
}

export function getStripePriceId(tier: PaidTier, cycle: BillingCycle, env: NodeJS.ProcessEnv = process.env): string | null {
  const key = PRICE_ENV_MAP[tier][cycle];
  const val = env[key]?.trim();
  return val && val.length > 0 ? val : null;
}

export function tierFromStripePriceId(priceId: string, env: NodeJS.ProcessEnv = process.env): { tier: PaidTier; cycle: BillingCycle } | null {
  for (const tier of Object.keys(PRICE_ENV_MAP) as PaidTier[]) {
    for (const cycle of ['monthly', 'yearly'] as const) {
      if (env[PRICE_ENV_MAP[tier][cycle]]?.trim() === priceId) {
        return { tier, cycle };
      }
    }
  }
  return null;
}

export async function stripeFormRequest<T = Record<string, unknown>>(
  path: string,
  params: Record<string, string>,
  secretKey = process.env.STRIPE_SECRET_KEY ?? '',
): Promise<T> {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(params).toString(),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) {
    throw new Error(data?.error?.message || `Stripe API error (${res.status})`);
  }
  return data;
}

/** Verifies Stripe `Stripe-Signature` header (`t=...,v1=...`) within a 5-minute tolerance. */
export function verifyStripeWebhookSignature(
  payload: string,
  signatureHeader: string | null,
  webhookSecret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const parts = signatureHeader.split(',').map((s) => s.trim());
  const tPart = parts.find((p) => p.startsWith('t='));
  const v1Parts = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!tPart || v1Parts.length === 0) return false;

  const timestamp = Number(tPart.slice(2));
  if (!Number.isFinite(timestamp) || Math.abs(nowSeconds - timestamp) > 300) return false;

  const expected = createHmac('sha256', webhookSecret).update(`${timestamp}.${payload}`).digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');

  return v1Parts.some((sig) => {
    const sigBuf = Buffer.from(sig, 'utf8');
    return sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf);
  });
}
