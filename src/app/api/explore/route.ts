import { NextRequest, NextResponse } from 'next/server';
import { getExploreCatalog } from '@/src/modules/feed-home/server/explore/catalog.service';
import { addressOf, countTryMemory } from '@/src/server/infrastructure/rateLimit';
import { jsonWithEtag } from '@/src/server/infrastructure/http/etag';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request?: NextRequest) {
  try {
    const ip = request ? addressOf(request) : null;
    if (ip && !countTryMemory('explore-catalog', ip, 600, 60)) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: { 'Cache-Control': 'no-store' } });
    }
    return jsonWithEtag(request, await getExploreCatalog(), {
      cacheControl: 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
    });
  } catch (error) {
    console.error('[API Explore Error]:', error);
    return NextResponse.json({ error: 'Could not load cohorts' }, { status: 503 });
  }
}
