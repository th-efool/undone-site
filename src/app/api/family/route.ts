import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { FamilyError, getFamilyOverview, renameFamily } from '@/src/modules/auth-user/server/family/family.service';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Sign in with your own account.' }, { status: 401 });
  }
  return NextResponse.json(await getFamilyOverview(user.id), { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function PATCH(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const parsed = z.object({ name: z.string().min(1).max(60) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid family name.' }, { status: 400 });
  try {
    const updated = await renameFamily(user.id, parsed.data.name);
    return NextResponse.json({ ok: true, name: updated.name });
  } catch (err) {
    if (err instanceof FamilyError) return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json({ error: 'Could not rename family.' }, { status: 500 });
  }
}
