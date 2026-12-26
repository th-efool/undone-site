import { NextResponse } from 'next/server';
import { auth } from '@/src/server/infrastructure/auth/auth.config';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { loadTrips } from '@/src/modules/feed-home/server/explore/suitcase.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  try {
    const user = (await auth())?.user;
    const userId = isSharedGuestAccount(user) ? undefined : user?.id;
    // Signed out, or the account all guests share: an empty suitcase, not an error.
    return NextResponse.json({ trips: userId ? await loadTrips(userId) : [] }, { headers });
  } catch (error) {
    console.error('[API Explore Suitcase Error]:', error);
    return NextResponse.json({ error: 'Could not load your labels' }, { status: 503, headers });
  }
}
