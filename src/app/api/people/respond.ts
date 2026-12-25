import { after, NextResponse } from 'next/server';
import type { z } from 'zod';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { rateLimiterService } from '@/src/modules/messaging/server/messaging/rate-limiter.service';
import { SocialError, wasHere } from '@/src/modules/social/server/people';
import { socialUser } from '@/src/modules/social/server/session';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'private, no-store' } });
type Limit = readonly [what: string, most: number, seconds: number];
export const LIMIT = {
  search: ['search', 90, 60], look: ['look', 120, 60], name: ['name', 60, 60], follow: ['follow', 50, 86_400], act: ['act', 60, 60], report: ['report', 10, 3600], save: ['save', 60, 3600], photo: ['photo', 30, 86_400],
} as const satisfies Record<string, Limit>;

/** Refuses whoever does something too often. */
export async function notTooOften(userId: string, [what, most, seconds]: Limit) {
  const { allowed } = await rateLimiterService.checkRateLimit(`ratelimit:people:${what}:${userId}`, most, seconds);
  if (!allowed) throw new SocialError(seconds > 3600 ? 'That’s enough for one day. Come back tomorrow.' : 'Give it a little while, then try again.', 429);
}

/** What every people route does around its one line of work: who is asking, may they, and plain words when it fails. Null is "nobody there". */
export async function answer(work: (user: { id: string; guest: boolean }) => Promise<unknown>, { changes }: { changes?: Request } = {}) {
  const origin = changes && validateMutationOrigin(changes);
  if (origin && !origin.valid) return origin.errorResponse!;
  const user = await socialUser();
  if (!user) return fail('Sign in first.', 401);
  if (changes && user.guest) return fail('Sign in with your own account first. Everybody shares this one.', 403);
  try {
    const found = await work(user);
    after(() => wasHere(user.id).catch(() => undefined));
    return found === null ? fail('We couldn’t find them.', 404) : NextResponse.json(found, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof SocialError) return fail(error.message, error.status);
    console.error('[people] failed', error);
    return fail('That didn’t work. Try again.', 500);
  }
}

/** The body, checked. */
export async function read<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new SocialError('That didn’t work. Check what you wrote and try again.');
  return parsed.data;
}
