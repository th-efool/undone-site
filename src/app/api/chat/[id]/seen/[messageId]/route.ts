import { chatRoute } from '@/src/app/api/chat/handle';
import { seenBy } from '@/src/modules/messaging/server/chat/details';

export const dynamic = 'force-dynamic';

export const GET = chatRoute<{ id: string; messageId: string }>(({ me, params }) => seenBy(me, params.id, params.messageId));
