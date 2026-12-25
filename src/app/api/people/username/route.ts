import { nameTrouble } from '../names';
import { LIMIT, answer, notTooOften } from '../respond';

export const dynamic = 'force-dynamic';

/** `?name=`: `{ free, why }`, while somebody is typing. */
export async function GET(request: Request) {
  const name = new URL(request.url).searchParams.get('name') ?? '';
  return answer(async ({ id }) => {
    await notTooOften(id, LIMIT.name);
    const why = await nameTrouble(id, name);
    return { free: !why, why };
  });
}
