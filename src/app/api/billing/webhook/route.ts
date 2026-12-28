import { NextResponse } from 'next/server';
import { verifyStripeWebhookSignature } from '@/src/server/infrastructure/entitlements/stripe';
import { handleStripeWebhookEvent } from '@/src/modules/auth-user/server/billing/billing.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET ?? '';
  if (!secret) {
    return NextResponse.json({ error: 'Webhook secret not configured.' }, { status: 503 });
  }
  const rawBody = await request.text();
  const sig = request.headers.get('stripe-signature');
  if (!verifyStripeWebhookSignature(rawBody, sig, secret)) {
    return NextResponse.json({ error: 'Invalid Stripe signature.' }, { status: 400 });
  }

  try {
    const event = JSON.parse(rawBody) as { type: string; data?: { object?: Record<string, unknown> } };
    await handleStripeWebhookEvent(event);
    return NextResponse.json({ received: true });
  } catch (err) {
    console.error('[billing/webhook]', err);
    return NextResponse.json({ error: 'Webhook processing failed.' }, { status: 500 });
  }
}
