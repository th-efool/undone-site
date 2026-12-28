import { NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await getUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (isSharedGuestAccount(user)) {
      return NextResponse.json({ error: 'Guest accounts cannot export data' }, { status: 403 });
    }

    const [profile, preferences, notifications, cohorts] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: { id: true, name: true, email: true, username: true, bio: true, createdAt: true },
      }),
      prisma.userPreference.findUnique({ where: { userId: user.id } }),
      prisma.notificationPreference.findUnique({ where: { userId: user.id } }),
      prisma.cohortMember.findMany({
        where: { userId: user.id },
        select: { cohortId: true, role: true, joinedAt: true },
      }),
    ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      profile,
      preferences,
      notifications,
      cohorts,
    };

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="undone-data-export.json"',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    console.error('Failed to export user data:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
