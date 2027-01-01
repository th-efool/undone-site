import { leave } from '@/src/modules/notes/server/sharing/sharing';
import { change } from '../../respond';

export const dynamic = 'force-dynamic';

/** Takes somebody else's note off my list. */
export const DELETE = (request: Request, { params }: { params: Promise<{ id: string }> }) => change(request, 'act', async (me) => leave(me, (await params).id));
