import { NextRequest, NextResponse } from 'next/server';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import type { Prisma } from '@/generated/prisma/client';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { mergeUserPreferences, queueOverridesPatchSchema } from '@/src/shared/preferences/contracts';

export const dynamic = 'force-dynamic';

export async function PATCH(req: NextRequest) {
  try {
    const originCheck = validateMutationOrigin(req);
    if (!originCheck.valid && originCheck.errorResponse) return originCheck.errorResponse;

    const user = await getUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (isSharedGuestAccount(user)) {
      return NextResponse.json({ error: 'Guest accounts cannot persist queue overrides' }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const parsed = queueOverridesPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid queue overrides' }, { status: 400 });
    }

    const existing = await prisma.userPreference.findUnique({ where: { userId: user.id } });
    const current = mergeUserPreferences(existing);
    const nextQueue = { ...current.queueOverrides, ...parsed.data };

    const saved = await prisma.userPreference.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        queueOverrides: nextQueue as unknown as Prisma.InputJsonValue,
      },
      update: {
        queueOverrides: nextQueue as unknown as Prisma.InputJsonValue,
      },
    });

    return NextResponse.json(mergeUserPreferences(saved).queueOverrides, {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    console.error('Failed to update queue overrides:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
