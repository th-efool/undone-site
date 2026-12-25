import { z } from 'zod';
import { mySharing, startSharing } from '@/src/modules/notes/server/sharing/sharing';
import { change, lookIn, read } from './respond';

export const dynamic = 'force-dynamic';

export const GET = () => lookIn(async (me) => (me.guest ? { guest: true, notes: [], cohorts: [] } : mySharing(me)));

const schema = z.object({ noteId: z.string().min(1).max(200), kind: z.enum(['canvas', 'kanban']) });
export const POST = (request: Request) => change(request, 'act', async (me) => startSharing(me, await read(request, schema)));
