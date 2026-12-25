import { body, chatRoute } from '@/src/app/api/chat/handle';
import { mineInput } from '@/src/modules/messaging/server/chat/input';
import { keep } from '@/src/modules/messaging/server/chat/mine';

export const dynamic = 'force-dynamic';

export const PATCH = chatRoute<{ id: string }>(async ({ me, params, request }) => keep(me, params.id, await body(request, mineInput)));
