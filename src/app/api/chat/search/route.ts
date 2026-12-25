import { chatRoute } from '@/src/app/api/chat/handle';
import { search } from '@/src/modules/messaging/server/chat/search';

export const dynamic = 'force-dynamic';

export const GET = chatRoute(({ me, query }) => search(me, query.get('q') ?? '', query.get('in') ?? undefined, Number(query.get('before')) || undefined));
