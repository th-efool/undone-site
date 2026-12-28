import { NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { guestEntitlements } from '@/src/server/infrastructure/entitlements/resolver';
import { getBillingStatus } from '@/src/modules/auth-user/server/billing/billing.service';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    const g = guestEntitlements();
    return NextResponse.json(
      { ...g, stripeConfigured: false },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
  const status = await getBillingStatus(user.id);
  return NextResponse.json(status, { headers: { 'Cache-Control': 'private, no-store' } });
}
