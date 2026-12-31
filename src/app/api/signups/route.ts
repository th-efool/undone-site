import { NextRequest, NextResponse } from 'next/server';
import { addressOf } from '@/src/server/infrastructure/rateLimit';
import { COOKIE, HOURS, isSetUp, mayTry, unlock } from '@/src/modules/landing/server/signupsLock';

export const dynamic = 'force-dynamic';

const back = (query = '') => new NextResponse(null, { status: 303, headers: { Location: `/signups${query}`, 'Cache-Control': 'no-store' } });

/** The password form on /signups, and its Lock button. */
export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  if (form?.has('lock')) {
    const res = back();
    res.cookies.delete(COOKIE);
    return res;
  }
  if (!isSetUp()) return back('?no=unset');
  const typed = form?.get('password');
  const ip = addressOf(req) ?? 'unknown';
  try {
    if (!(await mayTry(ip))) return back('?no=wait');
  } catch (error) {
    console.error('Sign-ups lock failed:', error instanceof Error ? error.name : 'unknown');
    return back('?no=down');
  }
  const key = typeof typed === 'string' ? unlock(typed) : null;
  if (!key) return back('?no=wrong');
  const res = back();
  res.cookies.set(COOKIE, key, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge: HOURS * 3600 });
  return res;
}
