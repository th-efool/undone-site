import { NextResponse } from 'next/server';
import { z } from 'zod';
import { parseJsonWithLimit, validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { cohortEvents, planEvent } from '@/src/modules/studyroom/server/studyroom/events.service';
import { EVENT } from '@/src/modules/studyroom/shared/events/contracts';
import { failed, mayAsk } from './answer';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ id: string }> };

const input = z.object({ startsAt: z.iso.datetime({ offset: true }), minutes: z.literal(EVENT.minutes), title: z.string().trim().max(EVENT.title).optional() });

/** What is planned in this cohort, for the people in it. */
export async function GET(_request: Request, { params }: Context) {
  const { userId, refused } = await mayAsk();
  if (refused) return refused;
  try {
    return NextResponse.json(await cohortEvents(userId, (await params).id), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return failed(error); }
}

/** Plans one. */
export async function POST(request: Request, { params }: Context) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const { userId, refused } = await mayAsk();
  if (refused) return refused;
  const body = await parseJsonWithLimit(request);
  if (body.errorResponse) return body.errorResponse;
  const parsed = input.safeParse(body.data);
  if (!parsed.success) return NextResponse.json({ error: 'That didn’t work. Reload the page and try again.' }, { status: 400 });
  try {
    return NextResponse.json(await planEvent(userId, (await params).id, parsed.data), { status: 201 });
  } catch (error) { return failed(error); }
}
