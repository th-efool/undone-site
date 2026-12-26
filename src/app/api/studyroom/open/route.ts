import { NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { openRoomsNow } from '@/src/modules/studyroom/server/studyroom/open-rooms.service';

export const dynamic = 'force-dynamic';

/** Who is in the always-open rooms. The rooms themselves are known to the client. */
export async function GET() {
  try {
    return NextResponse.json({ rooms: await openRoomsNow((await getUser())?.id) }, { headers: { 'Cache-Control': 'private, max-age=5' } });
  } catch (error) {
    console.error('Failed to read the open rooms:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
