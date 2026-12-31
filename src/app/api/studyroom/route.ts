import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { roomDiscoveryService } from '@/src/modules/studyroom/server/studyroom/room-discovery.service';
import { myEvents } from '@/src/modules/studyroom/server/studyroom/events.service';
import { studyRoomService } from '@/src/modules/studyroom/server/studyroom/studyroom.service';
import { type DiscoveryTab, StudyRoomError } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { ensureOpenRooms, guestSeats } from '@/src/modules/studyroom/server/studyroom/open-rooms.service';
import { recordPresence } from '@/src/modules/social/server/activity';
import { studyRoomCache } from './cache';
import { rateLimiterService } from '@/src/modules/messaging/server/messaging/rate-limiter.service';
import { studyRoomMetricsService } from '@/src/modules/studyroom/server/studyroom/studyroom-metrics.service';
import { validateMutationOrigin, parseJsonWithLimit, validateBoundedString } from './security';

export async function GET(req: Request): Promise<Response>;
export async function GET(): Promise<Response>;
export async function GET(req?: Request): Promise<Response> {
  try {
    const ifNoneMatch = req?.headers?.get('if-none-match');

    // 0. Check for Phase 3 Query-backed Discovery
    if (req) {
      const url = new URL(req.url, 'http://localhost');
      const hasDiscoveryQuery =
        url.searchParams.has('tab') ||
        url.searchParams.has('query') ||
        url.searchParams.has('tag') ||
        url.searchParams.has('cohortId') ||
        url.searchParams.has('cursor') ||
        url.searchParams.has('availableOnly') ||
        url.searchParams.get('format') === 'v2';

      if (hasDiscoveryQuery) {
        const user = await getUser();
        const tab = (url.searchParams.get('tab') || 'discover') as DiscoveryTab;
        if (!['discover', 'cohorts', 'my-rooms', 'recent'].includes(tab)) {
          return NextResponse.json({ error: 'Unknown discovery tab' }, { status: 400 });
        }
        const queryText = url.searchParams.get('query') || undefined;
        const cohortId = url.searchParams.get('cohortId') || undefined;
        const tag = url.searchParams.get('tag') || undefined;
        const language = url.searchParams.get('language') || undefined;
        const availableOnly = url.searchParams.get('availableOnly') === 'true';
        const cursor = url.searchParams.get('cursor') || undefined;
        const limitParam = url.searchParams.get('limit');
        const parsedLimit = limitParam ? Number.parseInt(limitParam, 10) : 12;
        const limit = Number.isFinite(parsedLimit) ? parsedLimit : 12;

        const discoveryResult = await roomDiscoveryService.discoverRooms(
          {
            tab,
            query: queryText,
            cohortId,
            tag,
            language,
            availableOnly,
            cursor,
            limit,
          },
          user?.id ?? null
        );

        // Home shows my events next to the rooms.
        const answer = user?.id && url.searchParams.has('events') ? { ...discoveryResult, events: await myEvents(user.id) } : discoveryResult;
        const etag = `W/"${createHash('sha256')
          .update(JSON.stringify(answer))
          .digest('hex')}"`;
        const discoveryHeaders = {
          'Cache-Control': 'private, no-cache',
          ETag: etag,
        };

        if (ifNoneMatch && ifNoneMatch === etag) {
          return new Response(null, {
            status: 304,
            headers: discoveryHeaders,
          });
        }

        return Response.json(answer, {
          headers: discoveryHeaders,
        });
      }
    }

    // 1. In-memory 5-second micro-cache check
    if (Date.now() < studyRoomCache.cachedRoomsExpiresAt && studyRoomCache.cachedRooms !== null) {
      const cacheHeaders = {
        'Cache-Control': 'public, s-maxage=5, stale-while-revalidate=15',
        ETag: studyRoomCache.cachedRoomsEtag,
      };

      if (ifNoneMatch && ifNoneMatch === studyRoomCache.cachedRoomsEtag) {
        return new Response(null, {
          status: 304,
          headers: cacheHeaders,
        });
      }

      return Response.json(studyRoomCache.cachedRooms, {
        headers: cacheHeaders,
      });
    }

    // 2. Cache miss: check and seed rooms once per worker lifecycle
    if (!studyRoomCache.roomsSeeded) {
      await ensureOpenRooms();
      studyRoomCache.roomsSeeded = true;
    }

    // Fetch public standalone rooms only (prevent leaking unlisted or private cohort rooms into public cache)
    const rooms = await prisma.studyRoom.findMany({
      where: {
        listing: { in: ['LISTED','PUBLIC'] },
        status: 'OPEN',
        cohortId: null,
      },
      select: {id:true,slug:true,title:true,thumbnail:true,status:true,onlineCount:true},
      orderBy: {
        createdAt: 'asc',
      },
    });

    const payload = rooms ?? [];
    const etag = `W/"${createHash('sha256')
      .update(JSON.stringify(payload))
      .digest('hex')}"`;

    studyRoomCache.cachedRooms = payload;
    studyRoomCache.cachedRoomsExpiresAt = Date.now() + 5000;
    studyRoomCache.cachedRoomsEtag = etag;

    const responseHeaders = {
      'Cache-Control': 'public, s-maxage=5, stale-while-revalidate=15',
      ETag: etag,
    };

    if (ifNoneMatch && ifNoneMatch === etag) {
      return new Response(null, {
        status: 304,
        headers: responseHeaders,
      });
    }

    return Response.json(studyRoomCache.cachedRooms, {
      headers: responseHeaders,
    });
  } catch (error) {
    console.error('Failed to fetch study rooms:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/** Guests share one account, so each tab only takes a seat of its own in an always-open room. */
async function guestAction(guestId: string, body: Record<string, unknown>) {
  const tab = validateBoundedString(body.tabId, 'tabId', 128);
  if (!tab.valid) return tab.errorResponse!;
  const tabId = String(body.tabId);
  try {
    switch (body.action) {
      case 'join': {
        const limit = await rateLimiterService.checkRoomJoinRateLimit(`${guestId}:${tabId}`);
        if (!limit.allowed) return NextResponse.json({ error: 'Too many join attempts. Please wait.', code: 'RATE_LIMIT_EXCEEDED' }, { status: 429, headers: rateLimiterService.createHeaders(limit) });
        return NextResponse.json(await guestSeats.join(guestId, String(body.roomId ?? ''), tabId));
      }
      case 'renew': {
        const renewed = await guestSeats.renew(guestId, tabId);
        return NextResponse.json(renewed, { status: renewed.success ? 200 : 409 });
      }
      case 'leave': return NextResponse.json(await guestSeats.leave(guestId, tabId));
      default: return NextResponse.json({ error: 'Make an account to do that.', code: 'GUEST_RESTRICTED' }, { status: 403 });
    }
  } catch (error) {
    if (error instanceof StudyRoomError) return NextResponse.json(error.toJSON(), { status: error.status });
    throw error;
  }
}

export async function POST(req: Request) {
  try {
    const originCheck = validateMutationOrigin(req);
    if (!originCheck.valid) {
      return originCheck.errorResponse!;
    }

    const bodyParsed = await parseJsonWithLimit<Record<string, unknown>>(req);
    if (bodyParsed.errorResponse) {
      return bodyParsed.errorResponse;
    }
    const body = bodyParsed.data ?? {};

    const user = await getUser();
    if (!user || !user.id) {
      studyRoomMetricsService.recordAuthorizationFailure('unauthorized');
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (isSharedGuestAccount(user)) return guestAction(user.id, body);

    const userId = user.id;
    const { action, roomId } = body ?? {};

    const cleanAction = typeof action === 'string' ? action.trim().toLowerCase() : '';
    const cleanRoomId = typeof roomId === 'string' ? roomId.trim() : '';

    if (cleanAction === 'join') {
      if (!cleanRoomId) {
        return NextResponse.json({ error: 'Room ID is required' }, { status: 400 });
      }

      const roomCheck = validateBoundedString(cleanRoomId, 'roomId', 128);
      if (!roomCheck.valid) return roomCheck.errorResponse!;

      const tabCheck = validateBoundedString(body.tabId, 'tabId', 128, false);
      if (!tabCheck.valid) return tabCheck.errorResponse!;

      const reqCheck = validateBoundedString(body.requestId, 'requestId', 128, false);
      if (!reqCheck.valid) return reqCheck.errorResponse!;

      const goalCheck = validateBoundedString(body.publicGoal, 'publicGoal', 280, false);
      if (!goalCheck.valid) return goalCheck.errorResponse!;

      const rateLimit = await rateLimiterService.checkRoomJoinRateLimit(userId);
      if (!rateLimit.allowed) {
        studyRoomMetricsService.recordRenewalFailure('rate_limited');
        return NextResponse.json(
          { error: 'Too many join attempts. Please wait.', code: 'RATE_LIMIT_EXCEEDED' },
          { status: 429, headers: rateLimiterService.createHeaders(rateLimit) }
        );
      }

      try {
        const startJoin = Date.now();
        const joinResult = await studyRoomService.joinRoom({
          userId,
          roomId: cleanRoomId,
          tabId: body.tabId as string | undefined,
          requestId: body.requestId as string | undefined,
          publicGoal: body.publicGoal as string | undefined,
          ...(typeof body.inviteCode === 'string' && body.inviteCode ? { inviteCode: body.inviteCode.slice(0, 64) } : {}),
        });
        studyRoomMetricsService.recordJoinLatency(Date.now() - startJoin);

        studyRoomCache.cachedRooms = null;
        studyRoomCache.cachedRoomsExpiresAt = 0;
        studyRoomCache.cachedRoomsEtag = '';

        return NextResponse.json(joinResult);
      } catch (err: unknown) {
        if (err instanceof StudyRoomError) {
          return NextResponse.json(err.toJSON(), { status: err.status });
        }
        throw err;
      }
    } else if (cleanAction === 'update_goal') {
      const { generation, tabId, publicGoal } = body;
      if (typeof generation !== 'number' || !tabId || !cleanRoomId) {
        return NextResponse.json(
          { error: 'tabId, roomId, and generation are required for goal update' },
          { status: 400 }
        );
      }

      const goalCheck = validateBoundedString(publicGoal, 'publicGoal', 280, false);
      if (!goalCheck.valid) return goalCheck.errorResponse!;

      const rateLimit = await rateLimiterService.checkRoomGoalRateLimit(userId, cleanRoomId);
      if (!rateLimit.allowed) {
        return NextResponse.json(
          { error: 'Too many goal update attempts. Please wait.', code: 'RATE_LIMIT_EXCEEDED' },
          { status: 429, headers: rateLimiterService.createHeaders(rateLimit) }
        );
      }

      try {
        const goalResult = await studyRoomService.updateParticipantGoal({
          userId,
          roomId: cleanRoomId,
          tabId: String(tabId),
          generation,
          publicGoal: publicGoal as string | null | undefined,
        });
        return NextResponse.json(goalResult);
      } catch (err: unknown) {
        if (err instanceof StudyRoomError) {
          return NextResponse.json(err.toJSON(), { status: err.status });
        }
        throw err;
      }
    } else if (cleanAction === 'renew' || cleanAction === 'renew_lease') {
      const { generation, tabId } = body;
      if (typeof generation !== 'number' || !tabId || !cleanRoomId) {
        return NextResponse.json({ error: 'tabId, roomId, and generation are required for renewal' }, { status: 400 });
      }

      const rateLimit = await rateLimiterService.checkRoomRenewRateLimit(userId, String(tabId));
      if (!rateLimit.allowed) {
        studyRoomMetricsService.recordRenewalFailure('rate_limited');
        return NextResponse.json(
          { error: 'Too many renewal attempts. Please wait.', code: 'RATE_LIMIT_EXCEEDED' },
          { status: 429, headers: rateLimiterService.createHeaders(rateLimit) }
        );
      }

      const renewResult = await studyRoomService.renewLease({
        userId,
        roomId: cleanRoomId,
        tabId: String(tabId),
        generation,
      });

      if (!renewResult.success) {
        studyRoomMetricsService.recordRenewalFailure('stale_generation');
        return NextResponse.json(renewResult, { status: 409 });
      }

      const { sat, ...renewed } = renewResult;
      if (sat) await recordPresence(userId, sat.from, sat.to).catch((error) => console.error('[studyroom] the stay was not counted', error));
      return NextResponse.json(renewed);
    } else if (cleanAction === 'leave') {
      try {
        const leaveResult = await studyRoomService.leaveRoom({
          userId,
          roomId: cleanRoomId || undefined,
          tabId: body.tabId as string | undefined,
          generation: typeof body.generation === 'number' ? body.generation : undefined,
          global: body.global === true || !body.tabId,
        });

        studyRoomCache.cachedRooms = null;
        studyRoomCache.cachedRoomsExpiresAt = 0;
        studyRoomCache.cachedRoomsEtag = '';

        return NextResponse.json(leaveResult);
      } catch (err: unknown) {
        if (err instanceof StudyRoomError) {
          return NextResponse.json(err.toJSON(), { status: err.status });
        }
        throw err;
      }
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('Study room operation failed:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
