import { chatRoute } from '@/src/app/api/chat/handle';
import { dropFile, serve } from '@/src/modules/messaging/server/chat/files';

export const dynamic = 'force-dynamic';

export const GET = chatRoute<{ id: string }>(({ me, params, request, query }) => serve(me, params.id, { range: request.headers.get('range'), download: query.has('download') }));
export const DELETE = chatRoute<{ id: string }>(({ me, params }) => dropFile(me, params.id));
