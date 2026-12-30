import { NextResponse } from 'next/server';
import { takeNews } from '@/src/modules/social/server/load';
import { socialUser, timeZoneOf } from '@/src/modules/social/server/session';
import { loadToday } from '@/src/modules/social/server/today';
import { MEMORY_HEADER } from '@/src/modules/social/shared/moments/memory';

export const dynamic = 'force-dynamic';

/** The page sends along what it brought up by itself since the last answer (`shared/moments/memory.ts`), so that needs no request of its own. */
export async function GET(request: Request) {
  const user = await socialUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  try {
    const today = await loadToday(user.id, await timeZoneOf(), user.guest ? null : request.headers.get(MEMORY_HEADER));
    // Everybody shares the guest account, so there is nobody to tell.
    const news = user.guest ? [] : await takeNews(user.id);
    return NextResponse.json({ ...today, news }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('[social] today failed', error);
    return NextResponse.json({ error: 'Your friends didn’t load. Try again.' }, { status: 500 });
  }
}
