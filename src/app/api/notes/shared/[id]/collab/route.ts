import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { CollabEnvelope } from '@undone/canvas/collab';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { rateLimiterService } from '@/src/modules/messaging/server/messaging/rate-limiter.service';
import { collabHub } from '@/src/modules/notes/server/collab/collabHub';
import { readShared, SharingError } from '@/src/modules/notes/server/sharing/sharing';
import { socialUser } from '@/src/modules/social/server/session';
import { bytesOf } from '../../respond';

export const dynamic = 'force-dynamic';

const MAX_COLLAB_BODY_BYTES = 256 * 1024;
const KEEPALIVE_MS = 15_000;
const FRESH = { 'Cache-Control': 'private, no-store' };

const collabEnvelopeSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('ops'),
    peerId: z.string().min(1).max(128),
    seq: z.number().finite(),
    ops: z.array(z.any()).max(200),
  }),
  z.object({
    kind: z.literal('presence'),
    peerId: z.string().min(1).max(128),
    presence: z.object({
      peerId: z.string().min(1).max(128),
      name: z.string().max(120),
      color: z.string().max(32),
      cursor: z.object({ x: z.number().finite(), y: z.number().finite() }).nullable(),
      selection: z.array(z.string().max(128)).max(200),
      updatedAt: z.number().finite(),
    }),
  }),
  z.object({
    kind: z.literal('sync-request'),
    peerId: z.string().min(1).max(128),
  }),
  z.object({
    kind: z.literal('sync-state'),
    peerId: z.string().min(1).max(128),
    targetPeerId: z.string().min(1).max(128).optional(),
    doc: z.any(),
  }),
]);

type At = { params: Promise<{ id: string }> };

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: FRESH });
}

async function authorizeRead(id: string) {
  const me = await socialUser();
  try {
    const shared = await readShared(me, id);
    if (!shared) return { ok: false as const, response: fail('We couldn’t find that note.', 404) };
    return { ok: true as const, me };
  } catch (error) {
    if (error instanceof SharingError) {
      return { ok: false as const, response: fail(error.message, error.status) };
    }
    throw error;
  }
}

export async function GET(request: Request, { params }: At) {
  const { id } = await params;
  const auth = await authorizeRead(id);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const sinceRaw = Number.parseInt(url.searchParams.get('since') ?? '0', 10);
  const since = Number.isFinite(sinceRaw) && sinceRaw > 0 ? sinceRaw : 0;

  if (url.searchParams.get('mode') === 'poll') {
    return NextResponse.json(collabHub.since(id, since), { headers: FRESH });
  }

  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      const initial = collabHub.since(id, since);
      for (const event of initial.events) {
        send(`event: collab\ndata: ${JSON.stringify(event)}\n\n`);
      }

      const unsub = collabHub.subscribe(id, (event) => {
        send(`event: collab\ndata: ${JSON.stringify(event)}\n\n`);
      });
      if (!unsub) {
        send(`event: error\ndata: ${JSON.stringify({ error: 'Room listener limit reached' })}\n\n`);
        try {
          controller.close();
        } catch {
          // Already closed.
        }
        return;
      }

      const keepalive = setInterval(() => {
        send(': keepalive\n\n');
      }, KEEPALIVE_MS);

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(keepalive);
        unsub();
        request.signal?.removeEventListener('abort', cleanup);
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      };

      request.signal?.addEventListener('abort', cleanup);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'private, no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}

export async function POST(request: Request, { params }: At) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;

  const me = await socialUser();
  if (!me) return fail('Sign in first.', 401);
  if (me.guest) {
    return fail('Sign in with your own account first. Everybody shares this one.', 403);
  }

  const { id } = await params;
  try {
    const shared = await readShared(me, id);
    if (!shared) return fail('We couldn’t find that note.', 404);
  } catch (error) {
    if (error instanceof SharingError) return fail(error.message, error.status);
    throw error;
  }

  const rate = await rateLimiterService.checkRateLimit(`ratelimit:notes-collab:${me.id}`, 1200, 60);
  if (!rate.allowed) {
    return fail('Give it a little while, then try again.', 429);
  }

  let body: unknown;
  try {
    const raw = (await bytesOf(request, MAX_COLLAB_BODY_BYTES)).toString('utf8');
    body = JSON.parse(raw);
  } catch (error) {
    if (error instanceof SharingError) return fail(error.message, error.status);
    return fail('Invalid collab payload.', 400);
  }

  const parsed = collabEnvelopeSchema.safeParse(body);
  if (!parsed.success) {
    return fail('Invalid collab envelope.', 400);
  }

  const { seq } = collabHub.publish(id, parsed.data as CollabEnvelope);
  return NextResponse.json({ ok: true, seq }, { headers: FRESH });
}
