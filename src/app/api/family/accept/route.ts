import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { acceptFamilyInvite, FamilyError } from '@/src/modules/auth-user/server/family/family.service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Sign in with your own account to join a family plan.' }, { status: 401 });
  }
  const parsed = z.object({ token: z.string().min(1) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invite token is required.' }, { status: 400 });
  try {
    return NextResponse.json(await acceptFamilyInvite(user.id, parsed.data.token));
  } catch (err) {
    if (err instanceof FamilyError) return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json({ error: 'Could not accept invite.' }, { status: 500 });
  }
}
