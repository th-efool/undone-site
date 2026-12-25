import { NextResponse } from 'next/server';
import { socialUser, timeZoneOf } from '@/src/modules/social/server/session';
import { studyProgress } from '@/src/modules/studyroom/server/studyroom/progress.service';

export const dynamic = 'force-dynamic';

/** Minutes, rounds and streak. The shared guest account has none: everybody in it is somebody else. */
export async function GET() {
  const user = await socialUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  if (user.guest) return NextResponse.json(null, { headers: { 'Cache-Control': 'private, no-store' } });
  try {
    return NextResponse.json(await studyProgress(user.id, await timeZoneOf()), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Failed to read study progress:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
