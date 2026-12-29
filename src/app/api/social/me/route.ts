import { NextResponse } from 'next/server';
import { loadMyCard } from '@/src/modules/social/server/me';
import { socialUser, timeZoneOf } from '@/src/modules/social/server/session';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await socialUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  try {
    return NextResponse.json(await loadMyCard(user.id, await timeZoneOf()), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('[social] my card failed', error);
    return NextResponse.json({ error: 'That didn’t load. Try again.' }, { status: 500 });
  }
}
