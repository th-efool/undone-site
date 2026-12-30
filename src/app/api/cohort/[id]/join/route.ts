import { NextResponse } from 'next/server';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { auth } from '@/src/server/infrastructure/auth/auth.config';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { invalidateHomeServerCache } from '@/src/server/infrastructure/cache/homeServerCache';
import { invalidateFeedCatalogCache } from '@/src/server/infrastructure/cache/feedServerCache';
import { setCachedCohortMember } from '@/src/server/infrastructure/auth/permissionsCache';
import { canEnrollCohort } from '@/src/modules/cohort/server/cohort/cohortAccessPolicy';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { enrolLearner, refreshLearners } from '@/src/modules/cohort/server/cohort/enrolment.service';
import { TurnedAway } from '@/src/server/infrastructure/db/postgres/repositories/cohortDoor.repo';
import { isInviteCode } from '@/src/modules/cohort/server/cohort/inviteLink.service';
import { giveBack, useInvite as takeInvite } from '@/src/modules/cohort/server/manage/people';
import { friendsAround } from '@/src/modules/social/server/actions';
import { tell } from '@/src/modules/social/server/people';
import { syncEnrollmentMongoPreferences } from '@/src/modules/messaging/server/messaging/enrollment-effects.service';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const originCheck = validateMutationOrigin(request);
    if (!originCheck.valid && originCheck.errorResponse) return originCheck.errorResponse;

    const session = await auth();
    const userId = session?.user?.id;

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // One guest account serves every visitor: it may join what is open to all, never what somebody shared in private.
    const guest = isSharedGuestAccount(session.user);

    const { id: rawId } = await params;
    if (!rawId || typeof rawId !== 'string' || !rawId.trim()) {
      return NextResponse.json({ error: 'Cohort ID is required' }, { status: 400 });
    }

    const cohortId = rawId.trim();
    const cohort = await prisma.cohort.findUnique({
      where: { id: cohortId },
      select: {
        id: true,
        creatorId: true,
        title: true,
        members: { where: { userId }, select: { userId: true } },
        isPublished: true,
        visibility: true,
        community: {
          select: { id: true, chatEnabled: true },
        },
        _count: { select: { members: true } },
      },
    });

    if (!cohort) {
      return NextResponse.json({ error: 'Cohort not found' }, { status: 404 });
    }

    // An invite-only cohort opens with its link's code.
    let inviteCode: string | undefined;
    try {
      const body = await request.json();
      if (body && typeof body.inviteCode === 'string') inviteCode = body.inviteCode;
    } catch {
      // Body empty or not JSON
    }

    const isCreator = cohort.creatorId === userId;
    const enrollPolicy = canEnrollCohort(cohort, userId);
    // An invite sent to one address: it works once, and also where no link is open.
    const personal = inviteCode && !guest && !isCreator && !cohort.members.length ? await takeInvite(inviteCode, cohortId, userId) : null;

    if (!isCreator && !enrollPolicy.allowed) {
      if (guest) {
        return NextResponse.json({ error: 'Sign in with your own account to use an invite.' }, { status: 403 });
      }
      if (enrollPolicy.reason === 'requires_invitation') {
        if (!personal && (!inviteCode || !(await isInviteCode(cohortId, inviteCode)))) {
          return NextResponse.json(
            { error: 'This cohort needs an invite link that still works.' },
            { status: 403 }
          );
        }
      } else {
        return NextResponse.json(
          { error: 'Cohort is not currently available for enrollment' },
          { status: 403 }
        );
      }
    }

    // Idempotent; the creator keeps the CREATOR role.
    const membership = await enrolLearner(userId, cohortId, isCreator ? 'CREATOR' : 'EXPLORER').catch(async (error: unknown) => {
      if (personal) await giveBack(inviteCode!);
      throw error;
    });

    // Links get passed on, so whoever made the cohort hears who came in with one.
    if (inviteCode && !isCreator && !enrollPolicy.allowed && !cohort.members.length) {
      await tell(personal?.inviterId ?? cohort.creatorId, {
        type: 'cohort_joined', actorId: userId, title: `${session.user?.name || 'Somebody'} joined with your ${personal ? 'invite' : 'link'}`, body: cohort.title, ref: `/cohort/${cohortId}/overview`,
      });
    }

    // Joining never fails because the list of friends does.
    const friends = await friendsAround(userId, cohortId).then((list) => list.filter((friend) => friend.member), (error: unknown) => {
      console.error('Friends in this cohort could not be loaded', error);
      return [];
    });

    return NextResponse.json({
      success: true,
      enrolled: true,
      role: membership.role,
      communityId: cohort.community?.id ?? null,
      chatEnabled: !guest && (cohort.community?.chatEnabled ?? false),
      others: cohort._count?.members ?? 0,
      friends,
    });
  } catch (error) {
    if (error instanceof TurnedAway) return NextResponse.json({ error: error.message }, { status: 403 });
    console.error('Failed to join cohort', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

// Removing a subscription or hiding from Home
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const originCheck = validateMutationOrigin(request);
  if (!originCheck.valid && originCheck.errorResponse) return originCheck.errorResponse;

  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  // One guest leaving would take it away from all of them.
  if (isSharedGuestAccount(session.user)) return NextResponse.json({ error: 'Every guest shares this account. Make your own to change this.' }, { status: 403 });

  const { id: rawId } = await params;
  const cohortId = rawId?.trim();
  if (!cohortId) return NextResponse.json({ error: 'Cohort ID is required' }, { status: 400 });

  try {
    const cohort = await prisma.cohort.findUnique({
      where: { id: cohortId },
      select: { creatorId: true },
    });

    if (!cohort) {
      return NextResponse.json({ error: 'Cohort not found' }, { status: 404 });
    }

    const isCreator = cohort.creatorId === userId;

    // Secondary effect: mark hidden in MongoDB preferences
    await syncEnrollmentMongoPreferences({ userId, cohortId, action: 'hide' });

    if (!isCreator) {
      // Ordinary members lose SQL membership
      await prisma.cohortMember.deleteMany({ where: { userId, cohortId } });
      setCachedCohortMember(cohortId, userId, { isMember: false });
      refreshLearners(cohortId);
    } else {
      // Creators retain CREATOR role in SQL; hiding from Home is solely a personal preference
      setCachedCohortMember(cohortId, userId, { isMember: true, role: 'CREATOR' });
    }

    invalidateHomeServerCache(userId);
    invalidateFeedCatalogCache(userId);

    return NextResponse.json({ success: true, isCreator });
  } catch (error) {
    console.error('Failed to remove cohort subscription', error);
    return NextResponse.json({ error: 'Could not remove subscription' }, { status: 500 });
  }
}
