import { body, chatRoute } from '@/src/app/api/chat/handle';
import { runGroup } from '@/src/modules/messaging/server/chat/groups';
import { groupInput } from '@/src/modules/messaging/server/chat/input';

export const dynamic = 'force-dynamic';

export const POST = chatRoute<{ id: string }>(async ({ me, params, request }) => runGroup(me, params.id, await body(request, groupInput)));
