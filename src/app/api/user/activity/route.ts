import { NextResponse } from 'next/server';
import { z } from 'zod';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { auth } from '@/src/server/infrastructure/auth/auth.config';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { activityBuffer } from '@/src/server/infrastructure/logging/activityBuffer.service';
import { countTryMemory } from '@/src/server/infrastructure/rateLimit';

const MAX_EVENTS_PER_REQUEST = 50;
const MAX_METADATA_BYTES = 4096;

const activityEventSchema = z.object({
  eventType: z.string().min(1).max(80),
  entityId: z.string().min(1).max(160),
  metadata: z
    .record(z.string(), z.unknown())
    .refine((val) => JSON.stringify(val).length <= MAX_METADATA_BYTES, 'Metadata too large')
    .optional(),
  timestamp: z.number().finite().optional(),
});

const batchSchema = z.object({
  events: z.array(activityEventSchema).min(1).max(MAX_EVENTS_PER_REQUEST),
});

export async function POST(req: Request) {
  try {
    const originCheck = validateMutationOrigin(req);
    if (!originCheck.valid && originCheck.errorResponse) return originCheck.errorResponse;

    const session = await auth();
    const userId = session?.user?.id;

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (isSharedGuestAccount(session.user)) {
      return NextResponse.json({ success: true, buffered: 0 }, { status: 200 });
    }
    if (!countTryMemory('user-activity', userId, 600, 60)) {
      return NextResponse.json({ error: 'Too many activity updates' }, { status: 429 });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 });
    }

    // Handle batch events format
    if ('events' in body && (body as { events?: unknown }).events !== undefined) {
      const rawEvents = (body as { events?: unknown }).events;
      if (!Array.isArray(rawEvents) || rawEvents.length === 0) {
        return NextResponse.json(
          { error: 'events field must be a non-empty array' },
          { status: 400 }
        );
      }
      if (rawEvents.length > MAX_EVENTS_PER_REQUEST) {
        return NextResponse.json(
          { error: `events field must contain at most ${MAX_EVENTS_PER_REQUEST} items` },
          { status: 400 }
        );
      }
      const parsedBatch = batchSchema.safeParse(body);
      if (!parsedBatch.success) {
        return NextResponse.json(
          { error: 'Each event is missing required eventType or entityId string or exceeds size limits' },
          { status: 400 }
        );
      }

      for (const ev of parsedBatch.data.events) {
        activityBuffer.record({
          userId,
          eventType: ev.eventType,
          entityId: ev.entityId,
          metadata: ev.metadata,
          timestamp: ev.timestamp,
        });
      }

      return NextResponse.json({ success: true, buffered: parsedBatch.data.events.length }, { status: 200 });
    }

    // Handle single event format
    const parsedSingle = activityEventSchema.safeParse(body);
    if (!parsedSingle.success) {
      return NextResponse.json(
        { error: 'Missing required field: eventType and entityId must be non-empty strings' },
        { status: 400 }
      );
    }

    activityBuffer.record({
      userId,
      eventType: parsedSingle.data.eventType,
      entityId: parsedSingle.data.entityId,
      metadata: parsedSingle.data.metadata,
      timestamp: parsedSingle.data.timestamp,
    });

    return NextResponse.json({ success: true, buffered: 1 }, { status: 200 });
  } catch (error: unknown) {
    console.error('[API User Activity POST Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
