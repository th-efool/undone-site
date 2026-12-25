import { personCard } from '@/src/modules/social/server/profile';
import { LIMIT, answer, notTooOften } from '../../respond';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: otherId } = await params;
  return answer(async ({ id }) => {
    await notTooOften(id, LIMIT.look);
    return personCard(id, otherId);
  });
}
