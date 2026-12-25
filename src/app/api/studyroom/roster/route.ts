import { StudyRoomError } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { NextRequest, NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { guestSeats, streamsOf } from '@/src/modules/studyroom/server/studyroom/open-rooms.service';
import { studyRoomService } from '@/src/modules/studyroom/server/studyroom/studyroom.service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await getUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const roomId = searchParams.get('roomId');

    if (!roomId) {
      return NextResponse.json({ error: 'roomId query parameter is required' }, { status: 400 });
    }

    const roster = await studyRoomService.getRoomRoster(roomId, user.id);
    const [guests, streams] = await Promise.all([guestSeats.roster(roomId, { userId: user.id, tabId: searchParams.get('tab') }), streamsOf(roomId)]);
    return NextResponse.json([...roster, ...guests], {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store', 'X-Room-Streams': streams },
    });
  } catch (error) {
    if (error instanceof StudyRoomError) return NextResponse.json(error.toJSON(),{status:error.status});
    console.error('Failed to get room roster:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
