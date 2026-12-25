import { NextResponse } from 'next/server';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { removeEvent, setGoing } from '@/src/modules/studyroom/server/studyroom/events.service';
import { failed, mayAsk } from '../answer';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ id: string; eventId: string }> };

const change = (run: (userId: string, cohortId: string, eventId: string, request: Request) => Promise<Response>) => async (request: Request, { params }: Context) => {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const { userId, refused } = await mayAsk();
  if (refused) return refused;
  try {
    const { id, eventId } = await params;
    return await run(userId, id, eventId, request);
  } catch (error) { return failed(error); }
};

/** `{ going }`: whether I will be there. Saying it twice changes nothing. */
export const PUT = change(async (userId, cohortId, eventId, request) => {
  const going = (await request.json().catch(() => null))?.going;
  if (typeof going !== 'boolean') return NextResponse.json({ error: 'That didn’t work. Reload the page and try again.' }, { status: 400 });
  await setGoing(userId, cohortId, eventId, going);
  return NextResponse.json({ going });
});

/** Calls it off, for whoever planned it or runs the cohort. */
export const DELETE = change(async (userId, cohortId, eventId) => {
  await removeEvent(userId, cohortId, eventId);
  return new NextResponse(null, { status: 204 });
});
