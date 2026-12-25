import { SocialError } from '@/src/modules/social/server/people';
import { listPeople } from '@/src/modules/social/server/profile';
import { LISTS } from '@/src/modules/social/shared/people';
import { LIMIT, answer, notTooOften } from '../../respond';

export const dynamic = 'force-dynamic';

/** `?kind=followers|following|friends&cursor=` */
export async function GET(request: Request, { params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const { searchParams } = new URL(request.url);
  return answer(async ({ id }) => {
    const kind = LISTS.find((one) => one === searchParams.get('kind'));
    if (!kind) throw new SocialError('Followers, following or friends?');
    await notTooOften(id, LIMIT.look);
    return listPeople(id, username, kind, searchParams.get('cursor') ?? undefined);
  });
}
