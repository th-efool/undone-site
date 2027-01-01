import { live } from '@/src/modules/notes/server/sharing/live';
import { liveSchema } from '@/src/modules/notes/shared/live';
import { SHARE_LIMITS } from '@/src/modules/notes/shared/sharing';
import { ask, read } from '../../respond';

export const dynamic = 'force-dynamic';

/** What I changed, and what the others did since I last asked. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  ask(request, async (me) => live(me, (await params).id, await read(request, liveSchema, SHARE_LIMITS.contentBytes)));
