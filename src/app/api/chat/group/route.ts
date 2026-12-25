import { body, chatRoute } from '@/src/app/api/chat/handle';
import { newGroup } from '@/src/modules/messaging/server/chat/groups';
import { newGroupInput } from '@/src/modules/messaging/server/chat/input';

export const dynamic = 'force-dynamic';

export const POST = chatRoute(async ({ me, request }) => newGroup(me, await body(request, newGroupInput)));
