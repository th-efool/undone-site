import { body, chatRoute } from '@/src/app/api/chat/handle';
import { openInput } from '@/src/modules/messaging/server/chat/input';
import { openChat } from '@/src/modules/messaging/server/chat/open';

export const dynamic = 'force-dynamic';

export const POST = chatRoute(async ({ me, request }) => openChat(me, await body(request, openInput)));
