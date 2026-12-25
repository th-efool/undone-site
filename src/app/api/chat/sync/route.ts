import { chatRoute } from '@/src/app/api/chat/handle';
import { sync } from '@/src/modules/messaging/server/chat/sync';

export const dynamic = 'force-dynamic';

/** What changed since `since`, in all my chats and in the open one. */
export const GET = chatRoute(({ me, query }) => sync(me, query.get('since') ?? '', query.get('open')));
