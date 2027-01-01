import { NextResponse } from 'next/server';
import type { z } from 'zod';
import { notTooOften } from '@/src/app/api/people/respond';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { SharingError, type Reader } from '@/src/modules/notes/server/sharing/sharing';
import { SocialError } from '@/src/modules/social/server/people';
import { socialUser } from '@/src/modules/social/server/session';

const FRESH = { 'Cache-Control': 'private, no-store' };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: FRESH });

async function run(work: () => Promise<unknown>) {
  try {
    const found = await work();
    if (found === null) return fail('We couldn’t find that note.', 404);
    return found instanceof Response ? found : NextResponse.json(found, { headers: FRESH });
  } catch (error) {
    if (error instanceof SharingError || error instanceof SocialError) return fail(error.message, error.status);
    console.error('[notes] sharing failed', error);
    return fail('That didn’t work. Try again.', 500);
  }
}

/** For reading: whoever asks, signed in or not. */
export const look = async (work: (me: Reader | null) => Promise<unknown>) => run(async () => work(await socialUser()));
/** For lists of one's own or a cohort's. */
export const lookIn = async (work: (me: Reader) => Promise<unknown>) => {
  const me = await socialUser();
  return me ? run(() => work(me)) : fail('Sign in first.', 401);
};
const LIMITS = { act: ['notes-share', 120, 3600], content: ['notes-content', 900, 3600], picture: ['notes-picture', 600, 3600] } as const;
/** For changes: from our own page, by somebody with an account of their own. */
export async function change(request: Request, limit: keyof typeof LIMITS, work: (me: Reader) => Promise<unknown>) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const me = await socialUser();
  if (!me) return fail('Sign in first.', 401);
  if (me.guest) return fail('Sign in with your own account first. Everybody shares this one.', 403);
  return run(async () => {
    const ent = await resolveEntitlementsForUserId(me.id);
    const tierLimit: readonly [string, number, number] =
      limit === 'content'
        ? ['notes-content', ent.limits.shareContentUpdatesPerHour, 3600]
        : LIMITS[limit];
    await notTooOften(me.id, tierLimit);
    return work(me);
  });
}

const asked = new Map<string, { from: number; count: number }>();
/** At most this often a minute for one person, kept in memory: a question that is asked all the time should not cost a write of its own. */
function calm(userId: string, most = 120) {
  const now = Date.now();
  const before = asked.get(userId);
  if (!before || now - before.from > 60_000) {
    if (asked.size > 5_000) asked.clear();
    asked.set(userId, { from: now, count: 1 });
  } else if ((before.count += 1) > most) throw new SharingError('Give it a little while, then try again.', 429);
}
/** For an open note that asks again and again. */
export async function ask(request: Request, work: (me: Reader) => Promise<unknown>) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const me = await socialUser();
  if (!me) return fail('Sign in first.', 401);
  if (me.guest) return fail('Sign in with your own account first. Everybody shares this one.', 403);
  return run(async () => { calm(me.id); return work(me); });
}

/** The bytes sent, never more than allowed, whatever the header says. */
export async function bytesOf(request: Request, most: number): Promise<Buffer> {
  const parts: Uint8Array[] = [];
  let size = 0;
  if (Number(request.headers.get('content-length')) > most) throw new SharingError('This note is too large to share.', 413);
  const reader = request.body?.getReader();
  for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
    size += part.value.length;
    if (size > most) { await reader!.cancel(); throw new SharingError('This note is too large to share.', 413); }
    parts.push(part.value);
  }
  return Buffer.concat(parts);
}
export async function read<T>(request: Request, schema: z.ZodType<T>, most = 32_000): Promise<T> {
  const text = (await bytesOf(request, most)).toString('utf8');
  let body: unknown;
  try { body = JSON.parse(text); } catch { throw new SharingError('That didn’t work. Try again.'); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new SharingError('That didn’t work. Try again.');
  return parsed.data;
}

/** A picture, asked about anew each time: the moment a note stops being shared, it is gone. */
export const picture = (request: Request, { type, bytes, body, tag }: { type: string; bytes: number; body: BodyInit; tag: string }) => {
  const headers = { 'Cache-Control': 'private, no-cache', ETag: `"${tag}"`, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" };
  return request.headers.get('if-none-match') === headers.ETag
    ? new Response(null, { status: 304, headers })
    : new Response(body, { headers: { ...headers, 'Content-Type': type, 'Content-Length': String(bytes) } });
};
