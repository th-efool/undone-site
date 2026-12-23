import { NextResponse } from 'next/server';
import { z } from 'zod';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { enrolLearner } from '@/src/modules/cohort/server/cohort/enrolment.service';
import { act } from '@/src/modules/social/server/actions';
import { loadBodyDoubling } from '@/src/modules/social/server/load';
import { SocialError } from '@/src/modules/social/server/people';
import { socialUser, timeZoneOf } from '@/src/modules/social/server/session';
import { COMPANY, FACES, OUTFITS, PLACES } from '@/src/modules/social/shared/look';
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
  z.object({ action: z.literal('read') }),
  z.object({ action: z.literal('dress'), look: z.object({ face: z.enum(FACES), outfit: z.enum(OUTFITS), company: z.enum(COMPANY).nullable(), place: z.enum(PLACES) }) }),
  z.object({ action: z.literal('treat'), pledgeId: id, outfit: z.enum(OUTFITS) }),
  z.object({ action: z.literal('leave'), userId: id, item: z.enum(COMPANY).nullable(), text: z.string().trim().min(1).max(140) }),
  z.object({ action: z.literal('open'), parcelId: id }),
  z.object({ action: z.literal('tease'), userId: id, claim: z.number().int().min(0) }),
  z.object({ action: z.literal('guess'), parcelId: id, truth: z.boolean() }),
  z.object({ action: z.literal('excuse'), userId: id, excuse: z.number().int().min(0) }),
]);

export async function GET() {
  const user = await socialUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  try {
    return NextResponse.json(await loadBodyDoubling(user.id, await timeZoneOf()), FRESH);
  } catch (error) {
    console.error('[social] load failed', error);
    return NextResponse.json({ error: 'Your friends didn’t load. Try again.' }, { status: 500 });
  }
}

/** Every action answers with the page as it is afterwards. */
export async function POST(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await socialUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'That didn’t work. Reload the page and try again.' }, { status: 400 });
  try {
    const { message, join } = await act(user.id, parsed.data as SocialAction);
    if (join) await enrolLearner(user.id, join);
    return NextResponse.json({ message: message ?? null, data: await loadBodyDoubling(user.id, await timeZoneOf()) }, FRESH);
  } catch (error) {
    if (error instanceof SocialError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('[social] action failed', parsed.data.action, error);
    return NextResponse.json({ error: 'That didn’t work. Try again.' }, { status: 500 });
  }
}
