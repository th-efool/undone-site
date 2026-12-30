import { hasRoomAccess } from '@/src/modules/studyroom/server/studyroom/room-access';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { NextResponse } from 'next/server';
import { communityRepo } from '@/src/server/infrastructure/db/postgres/repositories/community.repo';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { compactPayload } from '@/src/shared/lib/compactPayload';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { messageService } from '@/src/modules/messaging/server/messaging/message.service';
import {
  MessagingConflictError,
  MessagingForbiddenError,
  MessagingNotFoundError,
  MessagingValidationError,
} from '@/src/modules/messaging/server/messaging/contracts';

export const dynamic = 'force-dynamic';

// The chat inside a study room. Every other chat goes through /api/chat, which knows about blocks, mutes and cleared history.

export async function POST(
  req: Request,
  { params }: { params: Promise<{ channelId: string }> }
) {
  try {
    const originCheck = validateMutationOrigin(req);
    if (!originCheck.valid && originCheck.errorResponse) return originCheck.errorResponse;

    const user = await getUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (isSharedGuestAccount(user)) {
      return NextResponse.json(
        { error: 'Guest accounts cannot send messages in study rooms' },
        { status: 403 }
      );
    }

    const { channelId } = await params;
    if (!(await prisma.channel.findFirst({ where: { id: channelId, studyRoom: { isNot: null } }, select: { id: true } }))) {
      return NextResponse.json({ error: 'Channel not found' }, { status: 404 });
    }
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const rawContent =
      typeof body === 'object' && body !== null && 'content' in body
        ? (body as { content: unknown }).content
        : undefined;

    if (typeof rawContent !== 'string') {
      return NextResponse.json({ error: 'Message content cannot be empty' }, { status: 400 });
    }

    const clientRequestId =
      typeof body === 'object' &&
      body !== null &&
      'clientRequestId' in body &&
      typeof (body as Record<string, unknown>).clientRequestId === 'string'
        ? (body as { clientRequestId: string }).clientRequestId
        : undefined;

    const replyToId =
      typeof body === 'object' &&
      body !== null &&
      'replyToId' in body &&
      typeof (body as Record<string, unknown>).replyToId === 'string'
        ? (body as { replyToId: string }).replyToId
        : undefined;

    try {
      const result = await messageService.sendMessage({
        channelId,
        authorId: user.id,
        content: rawContent,
        clientRequestId,
        replyToId,
      });

      return NextResponse.json(compactPayload(result.message), {
        status: result.isIdempotentReplay ? 200 : 201,
        headers: {
          'Cache-Control': 'private, no-store',
        },
      });
    } catch (domainErr) {
      if (domainErr instanceof MessagingConflictError) {
        return NextResponse.json({ error: domainErr.message }, { status: 409 });
      }
      if (domainErr instanceof MessagingForbiddenError) {
        return NextResponse.json({ error: domainErr.message }, { status: 403 });
      }
      if (domainErr instanceof MessagingNotFoundError) {
        return NextResponse.json({ error: domainErr.message }, { status: 404 });
      }
      if (domainErr instanceof MessagingValidationError) {
        return NextResponse.json({ error: domainErr.message }, { status: 400 });
      }
      throw domainErr;
    }
  } catch (error) {
    console.error('Failed to add message:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ channelId: string }> }
) {
  try {
    const user = await getUser();
    if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (isSharedGuestAccount(user)) {
      return NextResponse.json(
        { error: 'Guest accounts cannot read messages in study rooms' },
        { status: 403 }
      );
    }

    const { channelId } = await params;
    const channel = await prisma.channel.findUnique({
      where: { id: channelId },
      include: {
        studyRoom: {
          select: {
            id: true,
            status: true,
            cohortId: true,
          },
        },
      },
    });

    const room = channel?.studyRoom;
    if (!room) {
      return NextResponse.json({ error: 'Channel not found' }, { status: 404 });
    }
    if (!['active', 'open'].includes(room.status?.toLowerCase())) {
      return NextResponse.json({ error: 'Study room is not active' }, { status: 403 });
    }
    if (room.cohortId && !(await prisma.cohortMember.findUnique({ where: { cohortId_userId: { cohortId: room.cohortId, userId: user.id } } }))) {
      return NextResponse.json({ error: 'Cohort enrollment required to view messages' }, { status: 403 });
    }
    if (!(await hasRoomAccess(room.id, user.id))) {
      return NextResponse.json({ error: 'Active room lease required' }, { status: 403 });
    }

    const url = new URL(req.url);
    const rawLimit = Number.parseInt(url.searchParams.get('limit') || '50', 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 50;
    const before = url.searchParams.get('before') || undefined;

    const messages = await communityRepo.getChannelMessages(channelId, limit, before);

    // Reverse to return in chronological order for UI display
    return NextResponse.json(compactPayload([...messages].reverse()), {
      headers: {
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    console.error('Failed to get channel messages:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
