import { NextResponse } from 'next/server';
import { loadPulse } from '@/src/modules/social/server/load';
import { socialUser } from '@/src/modules/social/server/session';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await socialUser();
  const pulse = user ? await loadPulse(user.id).catch(() => null) : null;
  return NextResponse.json(pulse ?? { unread: 0, latest: null }, { headers: { 'Cache-Control': 'private, no-store' } });
}
