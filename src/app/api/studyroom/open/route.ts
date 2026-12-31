import { NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { openRoomsNow } from '@/src/modules/studyroom/server/studyroom/open-rooms.service';
import type { OpenRoomNow } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import { jsonWithEtag } from '@/src/server/infrastructure/http/etag';

export const dynamic = 'force-dynamic';

const OPEN_ROOMS_TTL_MS = 5_000;
const MAX_CACHE_ENTRIES = 200;
const openRoomsCache = new Map<string, { rooms: OpenRoomNow[]; expiresAt: number }>();

/** Who is in the always-open rooms. The rooms themselves are known to the client. */
export async function GET(request?: Request) {
  try {
    const userId = (await getUser())?.id ?? null;
    const cacheKey = userId ?? 'anon';
    const now = Date.now();
    const cached = openRoomsCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return jsonWithEtag(request, { rooms: cached.rooms }, {
        cacheControl: 'private, max-age=10, stale-while-revalidate=20',
      });
    }

    const rooms = await openRoomsNow(userId ?? undefined);
    if (openRoomsCache.size >= MAX_CACHE_ENTRIES) {
      openRoomsCache.clear();
    }
    openRoomsCache.set(cacheKey, { rooms, expiresAt: now + OPEN_ROOMS_TTL_MS });

    return jsonWithEtag(request, { rooms }, {
      cacheControl: 'private, max-age=10, stale-while-revalidate=20',
    });
  } catch (error) {
    console.error('Failed to read the open rooms:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
