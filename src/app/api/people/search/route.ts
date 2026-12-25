import { searchPeople } from '@/src/modules/social/server/profile';
import { LIMIT, answer, notTooOften } from '../respond';

export const dynamic = 'force-dynamic';

/** `?q=`: PersonRow[], best first. */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get('q') ?? '';
  return answer(async ({ id, guest }) => {
    if (guest) return [];
    await notTooOften(id, LIMIT.search);
    return searchPeople(id, query);
  });
}
