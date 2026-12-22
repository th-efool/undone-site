import { NextResponse } from 'next/server';
import { getExploreCatalog } from '@/src/modules/feed-home/server/explore/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(await getExploreCatalog(), {
      headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=30' },
    });
  } catch (error) {
    console.error('[API Explore Error]:', error);
    return NextResponse.json({ error: 'Could not load cohorts' }, { status: 503 });
  }
}
