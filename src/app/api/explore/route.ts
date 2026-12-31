import { NextRequest, NextResponse } from 'next/server';
import { getExploreCatalog } from '@/src/modules/feed-home/server/explore/catalog.service';
import { addressOf, countTry } from '@/src/server/infrastructure/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request?: NextRequest) {
  try {
    const ip = request ? addressOf(request) : null;
    if (ip && !(await countTry('explore-catalog', ip, 600, 60))) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json(await getExploreCatalog(), {
      headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=30' },
    });
  } catch (error) {
    console.error('[API Explore Error]:', error);
    return NextResponse.json({ error: 'Could not load cohorts' }, { status: 503 });
  }
}
