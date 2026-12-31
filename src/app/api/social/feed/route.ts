import { NextResponse } from 'next/server';
import { loadFeed } from '@/src/modules/social/server/feed';
import { socialUser } from '@/src/modules/social/server/session';
import { jsonWithEtag } from '@/src/server/infrastructure/http/etag';

export const dynamic = 'force-dynamic';

/** What friends pulled off lately. `?before=`: older ones. */
export async function GET(request: Request) {
  const user = await socialUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  try {
    return jsonWithEtag(
      request,
      await loadFeed(user.id, new URL(request.url).searchParams.get('before') ?? undefined),
      { cacheControl: 'private, no-cache' },
    );
  } catch (error) {
    console.error('[social] feed failed', error);
    return NextResponse.json({ error: 'The news didn’t load. Try again.' }, { status: 500 });
  }
}
