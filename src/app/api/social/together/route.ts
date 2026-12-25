import { NextResponse } from 'next/server';
import { z } from 'zod';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { PLACES } from '@/src/modules/messaging/shared/chat';
import { SocialError } from '@/src/modules/social/server/people';
import { socialUser } from '@/src/modules/social/server/session';
import { act, myClock } from '@/src/modules/social/server/together';
import { TOGETHER, WENT, type TogetherAction } from '@/src/modules/social/shared/cards';

export const dynamic = 'force-dynamic';
const FRESH = { headers: { 'Cache-Control': 'private, no-store' } };

const id = z.string().trim().min(1).max(128);
const doing = z.string().max(400);
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start'), minutes: z.literal(TOGETHER.minutes), doing: doing.optional(), place: z.enum(PLACES).optional(), userId: id.optional(), chatId: id.optional() }).refine((value) => !value.userId || !value.chatId),
  z.object({ action: z.literal('join'), id, doing: doing.optional() }),
  z.object({ action: z.literal('say'), id, doing }),
  z.object({ action: z.literal('finish'), id, went: z.enum(Object.keys(WENT) as (keyof typeof WENT)[]) }),
  z.object({ action: z.literal('leave'), id }),
  z.object({ action: z.literal('here'), id }),
]);

/** My clock, or null. */
export async function GET() {
  const user = await socialUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  try {
    return NextResponse.json({ running: await myClock(user.id) }, FRESH);
  } catch (error) {
    console.error('[social] clock failed', error);
    return NextResponse.json({ error: 'That didn’t work. Try again.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await socialUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'That didn’t work. Reload the page and try again.' }, { status: 400 });
  try {
    return NextResponse.json({ running: await act(user.id, parsed.data as TogetherAction) }, FRESH);
  } catch (error) {
    if (error instanceof SocialError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('[social] together failed', parsed.data.action, error);
    return NextResponse.json({ error: 'That didn’t work. Try again.' }, { status: 500 });
  }
}
