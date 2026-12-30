import { NextResponse } from 'next/server';
import { z } from 'zod';
import { LIMIT, notTooOften } from '@/src/app/api/people/respond';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { enrolLearner } from '@/src/modules/cohort/server/cohort/enrolment.service';
import { act } from '@/src/modules/social/server/actions';
import { SocialError } from '@/src/modules/social/server/people';
import { socialUser } from '@/src/modules/social/server/session';
import { COLOUR_NAMES, COMPANY, SHAPES } from '@/src/modules/social/shared/look';
import { PROMPTS } from '@/src/modules/social/shared/partners';
import type { SocialAction } from '@/src/modules/social/shared/contracts';

export const dynamic = 'force-dynamic';
const FRESH = { headers: { 'Cache-Control': 'private, no-store' } };

const id = z.string().trim().min(1).max(128);
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('befriend'), username: id.optional(), userId: id.optional(), code: id.optional() }).refine((value) => value.username || value.userId || value.code),
  z.object({ action: z.literal('answer'), friendshipId: id, accept: z.boolean() }),
  z.object({ action: z.literal('unfriend'), userId: id }),
  z.object({ action: z.literal('nudge'), userId: id, line: z.string().max(200) }),
  z.object({ action: z.literal('cheer'), userId: id }),
  z.object({ action: z.literal('invite'), userId: id, cohortId: id }),
  z.object({ action: z.literal('pledge'), userId: id, time: z.number().int().min(0).max(9).optional(), cohortId: id.optional() }),
  z.object({ action: z.literal('answer-pledge'), pledgeId: id, accept: z.boolean() }),
  z.object({ action: z.literal('rescue'), userId: id.optional() }),
  z.object({ action: z.literal('goal'), goal: z.number().int() }),
  z.object({ action: z.literal('read'), ids: z.array(id).min(1).max(20) }),
  z.object({ action: z.literal('look'), look: z.object({ shape: z.enum(SHAPES), color: z.enum(COLOUR_NAMES) }) }),
  z.object({ action: z.literal('partner'), userId: id, on: z.boolean() }),
  z.object({ action: z.literal('word'), userId: id, word: z.string().max(40) }),
  z.object({ action: z.literal('prompted'), prompt: z.enum(PROMPTS), did: z.boolean() }),
  z.object({ action: z.literal('leave'), userId: id, item: z.enum(COMPANY).nullable(), text: z.string().trim().min(1).max(140) }),
  z.object({ action: z.literal('open'), parcelId: id }),
  z.object({ action: z.literal('tease'), userId: id, claim: z.number().int().min(0) }),
  z.object({ action: z.literal('guess'), parcelId: id, truth: z.boolean() }),
  z.object({ action: z.literal('excuse'), userId: id, excuse: z.number().int().min(0) }),
]);

/** One thing done with a friend. Answers with what to say, and with what was in a present that was opened. */
export async function POST(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await socialUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  if (user.guest) return NextResponse.json({ error: 'Sign in with your own account first. Everybody shares this one.' }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'That didn’t work. Reload the page and try again.' }, { status: 400 });
  try {
    // The same count as following from anywhere else.
    if (parsed.data.action === 'befriend') await notTooOften(user.id, LIMIT.follow);
    const { message = null, join, inside } = await act(user.id, parsed.data as SocialAction);
    if (join) await enrolLearner(user.id, join);
    return NextResponse.json({ message, inside }, FRESH);
  } catch (error) {
    if (error instanceof SocialError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('[social] action failed', parsed.data.action, error);
    return NextResponse.json({ error: 'That didn’t work. Try again.' }, { status: 500 });
  }
}
