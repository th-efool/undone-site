import { loadPeoplePage, searchPeople } from '@/src/modules/social/server/profile';
import { LIMIT, answer, notTooOften } from './respond';

export const dynamic = 'force-dynamic';

/** The people page. With `?q=` the bare list that the old chat and the "Add a friend" sheet read; new pages ask `/search`. */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get('q');
  return answer(async ({ id, guest }) => {
    if (query === null) return loadPeoplePage(id);
    if (guest) return [];
    await notTooOften(id, LIMIT.search);
    return (await searchPeople(id, query)).map(({ person }) => ({ id: person.id, name: person.fullName, username: person.username, image: person.image }));
  });
}
