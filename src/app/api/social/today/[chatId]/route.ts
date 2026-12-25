import { NextResponse } from 'next/server';
import { socialUser } from '@/src/modules/social/server/session';
import { loadGroupToday } from '@/src/modules/social/server/today';

export const dynamic = 'force-dynamic';

/** Today's photo of one group, or of a friend and me. */
export async function GET(_request: Request, { params }: { params: Promise<{ chatId: string }> }) {
  const user = await socialUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  try {
    const photo = await loadGroupToday(user.id, (await params).chatId);
    return photo ? NextResponse.json(photo, { headers: { 'Cache-Control': 'private, no-store' } }) : NextResponse.json({ error: 'This chat isn’t here any more.' }, { status: 404 });
  } catch (error) {
    console.error('[social] group photo failed', error);
    return NextResponse.json({ error: 'The photo didn’t load. Try again.' }, { status: 500 });
  }
}
