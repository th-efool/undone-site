import { chatRoute } from '@/src/app/api/chat/handle';
import { shelfInput } from '@/src/modules/messaging/server/chat/input';
import { loadShelf } from '@/src/modules/messaging/server/chat/shelf';

export const dynamic = 'force-dynamic';

export const GET = chatRoute<{ id: string }>(({ me, params, query }) => {
  const { kind, before } = shelfInput.parse(Object.fromEntries(query));
  return loadShelf(me, params.id, kind, before);
});
