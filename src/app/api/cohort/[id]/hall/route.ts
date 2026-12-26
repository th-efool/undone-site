import { NextResponse } from 'next/server';
import { auth } from '@/src/server/infrastructure/auth/auth.config';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { hallOf } from '@/src/modules/cohort/server/hall/hall.service';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

/** For the people in the cohort, on an account of their own. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const user = (await auth())?.user;
    if (!user?.id) return NextResponse.json({ error: 'Sign in first.' }, { status: 401, headers });
    const inside = !isSharedGuestAccount(user) && await prisma.cohort.count({ where: { id, OR: [{ creatorId: user.id }, { members: { some: { userId: user.id } } }] } });
    if (!inside) return NextResponse.json({ error: 'For the people in this cohort.' }, { status: 403, headers });
    return NextResponse.json(await hallOf(user.id, id), { headers });
  } catch (error) {
    console.error('[hall] failed', error);
    return NextResponse.json({ error: 'That didn’t work. Try again.' }, { status: 500, headers });
  }
}
