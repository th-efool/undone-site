import { NextRequest, NextResponse } from 'next/server';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import type { Prisma } from '@/generated/prisma/client';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import {
  DEFAULT_USER_PREFERENCES,
  mergeUserPreferences,
  userPreferencesPatchSchema,
} from '@/src/shared/preferences/contracts';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await getUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (isSharedGuestAccount(user)) {
      return NextResponse.json(DEFAULT_USER_PREFERENCES, {
        status: 200,
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }

    const row = await prisma.userPreference.findUnique({
      where: { userId: user.id },
    });

    return NextResponse.json(mergeUserPreferences(row), {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    console.error('Failed to load user preferences:', error);
    return NextResponse.json(DEFAULT_USER_PREFERENCES, { status: 200 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const originCheck = validateMutationOrigin(req);
    if (!originCheck.valid && originCheck.errorResponse) return originCheck.errorResponse;

    const user = await getUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (isSharedGuestAccount(user)) {
      return NextResponse.json({ error: 'Guest accounts cannot persist preferences' }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const parsed = userPreferencesPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid preferences payload', details: parsed.error.flatten() }, { status: 400 });
    }

    const existing = await prisma.userPreference.findUnique({
      where: { userId: user.id },
    });
    const current = mergeUserPreferences(existing);
    const p = parsed.data;

    const next = {
      feed: p.feed ? { ...current.feed, ...p.feed } : current.feed,
      home: p.home ? { ...current.home, ...p.home } : current.home,
      social: p.social ? { ...current.social, ...p.social } : current.social,
      studyroom: p.studyroom ? { ...current.studyroom, ...p.studyroom } : current.studyroom,
      a11y: p.a11y ? { ...current.a11y, ...p.a11y } : current.a11y,
      queueOverrides: p.queueOverrides ? { ...current.queueOverrides, ...p.queueOverrides } : current.queueOverrides,
    };

    const saved = await prisma.userPreference.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        feed: next.feed as unknown as Prisma.InputJsonValue,
        home: next.home as unknown as Prisma.InputJsonValue,
        social: next.social as unknown as Prisma.InputJsonValue,
        studyroom: next.studyroom as unknown as Prisma.InputJsonValue,
        a11y: next.a11y as unknown as Prisma.InputJsonValue,
        queueOverrides: next.queueOverrides as unknown as Prisma.InputJsonValue,
      },
      update: {
        feed: next.feed as unknown as Prisma.InputJsonValue,
        home: next.home as unknown as Prisma.InputJsonValue,
        social: next.social as unknown as Prisma.InputJsonValue,
        studyroom: next.studyroom as unknown as Prisma.InputJsonValue,
        a11y: next.a11y as unknown as Prisma.InputJsonValue,
        queueOverrides: next.queueOverrides as unknown as Prisma.InputJsonValue,
      },
    });

    return NextResponse.json(mergeUserPreferences(saved), {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    console.error('Failed to update user preferences:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
