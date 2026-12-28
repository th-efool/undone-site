import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { BillingError, createCheckoutSession } from '@/src/modules/auth-user/server/billing/billing.service';

export const dynamic = 'force-dynamic';

const schema = z.object({
  tier: z.enum(['PRO', 'PRO_PLUS', 'ELITE', 'ELITE_PLUS']),
  cycle: z.enum(['monthly', 'yearly']).default('monthly'),
});

export async function POST(request: Request) {
  const originCheck = validateMutationOrigin(request);
  if (!originCheck.valid) return originCheck.errorResponse!;

  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Sign in with your own account to upgrade.' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid plan selection.' }, { status: 400 });
  }

  try {
    const result = await createCheckoutSession(user.id, parsed.data.tier, parsed.data.cycle, new URL(request.url).origin);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    if (err instanceof BillingError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[billing/checkout]', err);
    return NextResponse.json({ error: 'Could not start checkout.' }, { status: 500 });
  }
}
