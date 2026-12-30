import { hasRoomAccess } from '@/src/modules/studyroom/server/studyroom/room-access';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { NextRequest, NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { sprintService } from '@/src/modules/studyroom/server/studyroom/sprint.service';
import {
  MessagingConflictError,
  MessagingForbiddenError,
  MessagingNotFoundError,
} from '@/src/modules/messaging/server/messaging/contracts';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ roomSlug: string }> }
) {
  try {
    const user = await getUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (isSharedGuestAccount(user)) {
      return NextResponse.json({ error: 'Forbidden for guest accounts' }, { status: 403 });
    }

    const { roomSlug } = await params;
    const room = await sprintService.resolveRoom(roomSlug);
    if (!room) {
      return NextResponse.json({ error: 'Study room not found' }, { status: 404 });
    }

    if (!(await hasRoomAccess(room.id, user.id))) {
      return NextResponse.json({ error: 'Active room membership required' }, { status: 403 });
    }

    if (room.startsAt) await sprintService.joinEventSprint(room.id, user.id);
    const sprint = await sprintService.getCurrentRoomSprint(room.id);
    return NextResponse.json({ sprint }, {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    console.error('Failed to get current sprint:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ roomSlug: string }> }
) {
  try {
    const originCheck = validateMutationOrigin(req);
    if (!originCheck.valid && originCheck.errorResponse) return originCheck.errorResponse;

    const user = await getUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (isSharedGuestAccount(user)) {
      return NextResponse.json({ error: 'Forbidden for guest accounts' }, { status: 403 });
    }

    const { roomSlug } = await params;
    const room = await sprintService.resolveRoom(roomSlug);
    if (!room) {
      return NextResponse.json({ error: 'Study room not found' }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const { targetDurationSeconds, title } = body;

    const sprint = await sprintService.startSprint({
      userId: user.id,
      roomId: room.id,
      targetDurationSeconds,
      title,
    });

    return NextResponse.json(sprint, {
      status: 201,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    if (error instanceof MessagingForbiddenError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    if (error instanceof MessagingNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof MessagingConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error('Failed to start sprint:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
