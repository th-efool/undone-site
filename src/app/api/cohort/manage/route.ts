import { NextResponse } from 'next/server';
import { readMine } from '@/src/modules/cohort/server/manage';
import { socialUser } from '@/src/modules/social/server/session';

export const dynamic = 'force-dynamic';

/** Every cohort I run. */
export async function GET() {
  const user = await socialUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  try {
    return NextResponse.json({ ...(user.guest ? { cohorts: [], learning: 0 } : await readMine({ userId: user.id, via: 'web' })), guest: user.guest }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('[manage] list failed', error);
    return NextResponse.json({ error: 'Your cohorts didn’t load. Try again.' }, { status: 500 });
  }
}
