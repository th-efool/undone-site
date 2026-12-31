import { NextRequest, NextResponse } from 'next/server';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { sprintService } from '@/src/modules/studyroom/server/studyroom/sprint.service';
import { roomGovernanceService } from '@/src/modules/studyroom/server/studyroom/room-governance.service';
import { StudyRoomError, RoomValidationError } from '@/src/modules/studyroom/shared/studyroom/contracts';

export const dynamic = 'force-dynamic';

/** Owner offers the room to a successor (explicit or auto-picked), who has to accept. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ roomSlug: string }> }) {
  try {
    const originCheck = validateMutationOrigin(req);
    if (!originCheck.valid && originCheck.errorResponse) return originCheck.errorResponse;

    const user = await getUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized', code: 'ROOM_UNAUTHORIZED' }, { status: 401 });
    }
    const { roomSlug } = await params;
    const room = await sprintService.resolveRoom(roomSlug);
    if (!room) {
      return NextResponse.json({ error: 'Study room not found', code: 'ROOM_NOT_FOUND' }, { status: 404 });
    }
    const body = await req.json().catch(() => ({}));
    if (body.successorUserId !== undefined && body.successorUserId !== null && typeof body.successorUserId !== 'string') {
      throw new RoomValidationError('successorUserId must be a string');
    }
    const result = await roomGovernanceService.stepDownAsOwner(room.id, user.id, {
      successorUserId: body.successorUserId ?? null,
      leaving: body.leaving === true,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof StudyRoomError) {
      return NextResponse.json(error.toJSON(), { status: error.status });
    }
    console.error('Failed to step down as owner:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
