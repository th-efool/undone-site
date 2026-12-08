import { NextRequest, NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { sprintService } from '@/src/modules/studyroom/server/studyroom/sprint.service';
import { roomInviteService } from '@/src/modules/studyroom/server/studyroom/room-invite.service';
import { StudyRoomError } from '@/src/modules/studyroom/shared/studyroom/contracts';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ roomSlug: string }> };

async function handle(ctx: Ctx, run: (roomId: string, userId: string) => Promise<unknown>, label: string) {
  try {
    const user = await getUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized', code: 'ROOM_UNAUTHORIZED' }, { status: 401 });
    }
    const { roomSlug } = await ctx.params;
    const room = await sprintService.resolveRoom(roomSlug);
    if (!room) {
      return NextResponse.json({ error: 'Study room not found', code: 'ROOM_NOT_FOUND' }, { status: 404 });
    }
    const invite = await run(room.id, user.id);
    return NextResponse.json({ invite }, { status: 200, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof StudyRoomError) {
      return NextResponse.json(error.toJSON(), { status: error.status });
    }
    console.error(`Failed to ${label} room invite:`, error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/** Current invite link (owner / moderators of a PRIVATE room). */
export async function GET(_req: NextRequest, ctx: Ctx) {
  return handle(ctx, (roomId, userId) => roomInviteService.getInvite(roomId, userId), 'get');
}

/** Rotate the invite link; the old link stops working, admitted members keep access. */
export async function POST(_req: NextRequest, ctx: Ctx) {
  return handle(ctx, (roomId, userId) => roomInviteService.rotateInvite(roomId, userId), 'rotate');
}
