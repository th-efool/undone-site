import { auth } from '@/src/server/infrastructure/auth/auth.config';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import {
  getCachedCohortMember,
  setCachedCohortMember,
} from '@/src/server/infrastructure/auth/permissionsCache';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { insideCohort } from '@/src/modules/cohort/server/cohort/viewer.service';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const CREATOR_CACHE_TTL_MS = 5 * 60_000;
const MAX_CREATOR_CACHE = 2000;
const cohortCreatorCache = new Map<string, { creatorId: string; expiresAt: number }>();

async function getCohortCreatorId(cohortId: string): Promise<string | null> {
  const useCache = process.env.NODE_ENV !== 'test';
  const now = Date.now();
  if (useCache) {
    const cached = cohortCreatorCache.get(cohortId);
    if (cached && cached.expiresAt > now) {
      return cached.creatorId;
    }
  }

  const cohort = await prisma.cohort.findUnique({
    where: { id: cohortId },
    select: { creatorId: true },
  });
  if (!cohort) return null;

  if (useCache) {
    if (cohortCreatorCache.size >= MAX_CREATOR_CACHE) {
      cohortCreatorCache.clear();
    }
    cohortCreatorCache.set(cohortId, {
      creatorId: cohort.creatorId,
      expiresAt: now + CREATOR_CACHE_TTL_MS,
    });
  }
  return cohort.creatorId;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: cohortId } = await params;
  const headers = { 'Cache-Control': 'private, no-store' };

  try {
    const session = await auth();
    const userId = session?.user?.id;

    if (!userId) {
      return NextResponse.json({ enrolled: false, isCreator: false }, { headers });
    }

    const creatorId = await getCohortCreatorId(cohortId);

    if (creatorId === null) {
      return NextResponse.json({ enrolled: false, isCreator: false }, { status: 404, headers });
    }

    const inside = () => insideCohort(userId, cohortId, isSharedGuestAccount(session.user));
    const isCreator = creatorId === userId;
    if (isCreator) {
      setCachedCohortMember(cohortId, userId, { isMember: true, role: 'CREATOR' });
      return NextResponse.json({ enrolled: true, role: 'CREATOR', isCreator: true, inside: await inside() }, { headers });
    }

    const cached = getCachedCohortMember(cohortId, userId);
    if (cached !== null) {
      return NextResponse.json(
        { enrolled: cached.isMember, role: cached.role, isCreator: false, ...(cached.isMember && { inside: await inside() }) },
        { headers }
      );
    }

    const member = await prisma.cohortMember.findUnique({
      where: {
        cohortId_userId: {
          cohortId,
          userId,
        },
      },
      select: { role: true },
    });

    setCachedCohortMember(cohortId, userId, {
      isMember: Boolean(member),
      role: member?.role,
    });

    return NextResponse.json(
      { enrolled: Boolean(member), role: member?.role, isCreator: false, ...(member && { inside: await inside() }) },
      { headers }
    );
  } catch (error) {
    console.error('Failed to resolve cohort viewer state:', error);
    return NextResponse.json({ enrolled: false, isCreator: false }, { status: 500, headers });
  }
}
