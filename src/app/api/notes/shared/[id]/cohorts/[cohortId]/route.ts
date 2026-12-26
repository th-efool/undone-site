import { takeOut } from '@/src/modules/notes/server/sharing/sharing';
import { change } from '../../../respond';

export const dynamic = 'force-dynamic';

export const DELETE = (request: Request, { params }: { params: Promise<{ id: string; cohortId: string }> }) => change(request, 'act', async (me) => {
  const { id, cohortId } = await params;
  return takeOut(me, id, cohortId);
});
