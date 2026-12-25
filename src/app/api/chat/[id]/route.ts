import { chatRoute } from '@/src/app/api/chat/handle';
import { enter } from '@/src/modules/messaging/server/chat/access';
import { loadDetails } from '@/src/modules/messaging/server/chat/details';

export const dynamic = 'force-dynamic';

export const GET = chatRoute<{ id: string }>(async ({ me, params }) => loadDetails(me, await enter(me, params.id)));
