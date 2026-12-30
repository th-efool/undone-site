import { NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { studyroomPolicy } from '@/src/modules/studyroom/server/studyroom/studyroom.policy';
import { roomDiscoveryService } from '@/src/modules/studyroom/server/studyroom/room-discovery.service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await getUser();
    if (!user?.id) {
      return NextResponse.json({ cohorts: [] }, { status: 200 });
    }

    const [cohorts, { most }] = await Promise.all([roomDiscoveryService.getEligibleCohortsForCreation(user.id), studyroomPolicy.seatLimit(user.id)]);
    // `seats`: how many a room of theirs may have.
    return NextResponse.json({ cohorts, seats: most }, { status: 200 });
  } catch (error) {
    console.error('Failed to get eligible cohorts:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
