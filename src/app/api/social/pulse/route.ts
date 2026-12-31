import { loadPulse } from '@/src/modules/social/server/load';
import { socialUser } from '@/src/modules/social/server/session';
import { jsonWithEtag } from '@/src/server/infrastructure/http/etag';

export const dynamic = 'force-dynamic';

export async function GET(request?: Request) {
  const user = await socialUser();
  const pulse = user ? await loadPulse(user.id).catch(() => null) : null;
  return jsonWithEtag(request, pulse ?? { unread: 0, latest: null }, {
    cacheControl: 'private, no-cache',
  });
}
