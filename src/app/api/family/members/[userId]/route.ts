import { NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { FamilyError, removeFamilyMember } from '@/src/modules/auth-user/server/family/family.service';

export const dynamic = 'force-dynamic';

export async function DELETE(request: Request, { params }: { params: Promise<{ userId: string }> }) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const actor = await getUser();
  if (!actor?.id || isSharedGuestAccount(actor)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { userId } = await params;
  try {
    return NextResponse.json(await removeFamilyMember(actor.id, userId));
  } catch (err) {
    if (err instanceof FamilyError) return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json({ error: 'Could not remove member.' }, { status: 500 });
  }
}
