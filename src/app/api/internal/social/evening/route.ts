import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { remindEverybody } from '@/src/modules/social/server/evening';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Called by the daily cron in vercel.json, which sends CRON_SECRET by itself. */
export async function GET(request: Request) {
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const wanted = Buffer.from(`Bearer ${process.env.CRON_SECRET ?? ''}`);
  if (!process.env.CRON_SECRET || given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return NextResponse.json({ sent: await remindEverybody() });
}
