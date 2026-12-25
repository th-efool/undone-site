import { body, chatRoute } from '@/src/app/api/chat/handle';
import { pageInput, sendInput } from '@/src/modules/messaging/server/chat/input';
import { page, send } from '@/src/modules/messaging/server/chat/messages';

export const dynamic = 'force-dynamic';

export const GET = chatRoute<{ id: string }>(({ me, params, query }) => page(me, params.id, pageInput.parse(Object.fromEntries(query))));
export const POST = chatRoute<{ id: string }>(async ({ me, params, request }) => send(me, params.id, await body(request, sendInput)));
