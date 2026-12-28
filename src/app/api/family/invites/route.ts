import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import {
  createFamilyInvite,
  FamilyError,
  revokeFamilyInvite,
} from '@/src/modules/auth-user/server/family/family.service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const parsed = z.object({ email: z.string().email() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Valid email is required.' }, { status: 400 });
  try {
    const invite = await createFamilyInvite(user.id, parsed.data.email, new URL(request.url).origin);
    return NextResponse.json(invite, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    if (err instanceof FamilyError) return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json({ error: 'Could not create invite.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const parsed = z.object({ inviteId: z.string().min(1) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'inviteId is required.' }, { status: 400 });
  try {
    return NextResponse.json(await revokeFamilyInvite(user.id, parsed.data.inviteId));
  } catch (err) {
    if (err instanceof FamilyError) return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json({ error: 'Could not revoke invite.' }, { status: 500 });
  }
}
