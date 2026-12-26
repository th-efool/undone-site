import { countSave } from '@/src/modules/notes/server/sharing/sharing';
import { change } from '../../respond';

export const dynamic = 'force-dynamic';

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) => change(request, 'act', async (me) => countSave(me, (await params).id));
