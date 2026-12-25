import { loadProfile } from '@/src/modules/social/server/profile';
import { SEEN_AS, type SeenAs } from '@/src/modules/social/shared/people';
import { LIMIT, answer, notTooOften } from '../respond';

export const dynamic = 'force-dynamic';

/** By username or id. `?as=everyone|followers|friends` works on my own page only. */
export async function GET(request: Request, { params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const as = new URL(request.url).searchParams.get('as');
  return answer(async ({ id }) => {
    await notTooOften(id, LIMIT.look);
    return loadProfile(id, username, as !== null && Object.hasOwn(SEEN_AS, as) ? as as SeenAs : undefined);
  });
}
