import { NextRequest, NextResponse } from 'next/server';
import { addressOf } from '@/src/server/infrastructure/rateLimit';
import { join, mayJoin } from '@/src/modules/landing/server/waitlist';
import { readSignup } from '@/src/modules/landing/shared/waitlist';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  // Only a robot fills in the field nobody can see. It is told all went well.
  if (body?.website) return NextResponse.json({ ok: true });
  const signup = readSignup(body);
  if (!signup) return NextResponse.json({ error: 'Check your email and number.' }, { status: 400 });
  try {
    const ip = addressOf(req) ?? 'unknown';
    if (!(await mayJoin(ip))) return NextResponse.json({ error: 'Too many tries from here. Give it an hour.' }, { status: 429 });
    await join(signup);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Waitlist sign-up failed:', error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ error: 'That didn’t go through. Please try again.' }, { status: 500 });
  }
}
