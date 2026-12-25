import { body, chatRoute } from '@/src/app/api/chat/handle';
import { answerInput } from '@/src/modules/messaging/server/chat/input';
import { answerRequest } from '@/src/modules/messaging/server/chat/requests';

export const dynamic = 'force-dynamic';

export const POST = chatRoute<{ id: string }>(async ({ me, params, request }) => answerRequest(me, params.id, await body(request, answerInput)));
