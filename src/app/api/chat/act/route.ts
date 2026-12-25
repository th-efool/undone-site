import { body, chatRoute } from '@/src/app/api/chat/handle';
import { act } from '@/src/modules/messaging/server/chat/actions';
import { actionInput } from '@/src/modules/messaging/server/chat/input';

export const dynamic = 'force-dynamic';

export const POST = chatRoute(async ({ me, request }) => act(me, await body(request, actionInput)));
