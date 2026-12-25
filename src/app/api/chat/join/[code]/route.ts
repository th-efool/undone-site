import { chatRoute } from '@/src/app/api/chat/handle';
import { join, preview } from '@/src/modules/messaging/server/chat/groups';

export const dynamic = 'force-dynamic';

export const GET = chatRoute<{ code: string }>(({ me, params }) => preview(me, params.code));
export const POST = chatRoute<{ code: string }>(({ me, params }) => join(me, params.code));
