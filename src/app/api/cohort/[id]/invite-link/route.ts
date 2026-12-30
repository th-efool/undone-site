import { NextResponse } from 'next/server';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { closeInviteLink, getAudience, openInviteLink } from '@/src/modules/cohort/server/cohort/inviteLink.service';
import { friendsAround } from '@/src/modules/social/server/actions';
import { socialUser } from '@/src/modules/social/server/session';

export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ id: string }> };
type Run = (userId: string, cohortId: string) => ReturnType<typeof getAudience>;

/** GET: who can get in, and which friends to ask. POST: open the link. DELETE: close it; both for the owner and co-managers; a moderator may renew one that ended. */
const handle = (run: Run, mutates: boolean) => async (request: Request, { params }: Context) => {
  if (mutates) {
    const origin = validateMutationOrigin(request);
    if (!origin.valid) return origin.errorResponse!;
  }
  const user = await socialUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (mutates && user.guest) return NextResponse.json({ error: 'Sign in with your own account to invite people.' }, { status: 403 });
  try {
    const { id } = await params;
    const audience = await run(user.id, id);
    if (audience && user.guest) Object.assign(audience, { code: null, runs: false, decides: false });
    return audience
      ? NextResponse.json({ ...audience, friends: await friendsAround(user.id, id) }, { headers: { 'Cache-Control': 'private, no-store' } })
      : NextResponse.json({ error: 'Only the person who made this cohort can invite.' }, { status: 403 });
  } catch (error) {
    console.error('Invite link failed', error);
    return NextResponse.json({ error: 'The link didn’t change. Try again.' }, { status: 500 });
  }
};
export const GET = handle(getAudience, false);
export const POST = handle(openInviteLink, true);
export const DELETE = handle(closeInviteLink, true);
