import { chatRoute } from '@/src/app/api/chat/handle';
import { home } from '@/src/modules/messaging/server/chat/sync';

export const dynamic = 'force-dynamic';

/** Everything the messages page opens with. */
export const GET = chatRoute(({ me }) => home(me));
