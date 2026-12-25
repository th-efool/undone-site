import { NextResponse } from 'next/server';
import { z } from 'zod';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { socialUser, timeZoneOf } from '@/src/modules/social/server/session';
import { sit, standUp } from '@/src/modules/social/server/sitting';

export const dynamic = 'force-dynamic';

const schema = z.object({ leaving: z.boolean().optional() });

/** The player's sign of life, and its goodbye. */
export async function POST(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await socialUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'That didn’t work.' }, { status: 400 });
  try {
    await (parsed.data.leaving ? standUp(user.id) : sit(user.id, await timeZoneOf()));
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('[social] sitting failed', error);
    return NextResponse.json({ error: 'That didn’t work.' }, { status: 500 });
  }
}
