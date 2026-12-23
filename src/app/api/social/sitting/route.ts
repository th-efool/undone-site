import { NextResponse } from 'next/server';
import { z } from 'zod';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { socialUser, timeZoneOf } from '@/src/modules/social/server/session';
import { sit, standUp } from '@/src/modules/social/server/sitting';

export const dynamic = 'force-dynamic';

const id = z.string().trim().min(1).max(128);
const schema = z.object({ with: id.optional(), leaving: z.boolean().optional() });

/** The player, saying "I'm learning" or "I'm done". */
export async function POST(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await socialUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'That didn’t work.' }, { status: 400 });
  try {
    if (parsed.data.leaving) {
      await standUp(user.id);
      return new NextResponse(null, { status: 204 });
    }
    return NextResponse.json(await sit(user.id, { withId: parsed.data.with, timeZone: await timeZoneOf() }), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('[social] sitting failed', error);
    return NextResponse.json({ error: 'That didn’t work.' }, { status: 500 });
  }
}
