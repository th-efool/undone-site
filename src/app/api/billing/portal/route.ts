import { NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { BillingError, createPortalSession } from '@/src/modules/auth-user/server/billing/billing.service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const originCheck = validateMutationOrigin(request);
  if (!originCheck.valid) return originCheck.errorResponse!;

  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await createPortalSession(user.id, new URL(request.url).origin);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    if (err instanceof BillingError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Could not open billing portal.' }, { status: 500 });
  }
}
