import { NextResponse } from 'next/server';
import { z } from 'zod';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { chatUser, type Me } from '@/src/modules/messaging/server/chat/access';
import { ChatError } from '@/src/modules/messaging/server/chat/people';
import { MessagingRateLimitError, MessagingValidationError } from '@/src/modules/messaging/server/messaging/contracts';

const fail = (error: string, status: number, headers = {}) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'private, no-store', ...headers } });
type Ask<P> = { me: Me; params: P; request: Request; query: URLSearchParams };

/** Every chat route: who is asking, from our own page, and what went wrong in words the page can show. The shared guest account only looks. */
export const chatRoute = <P = object>(run: (ask: Ask<P>) => Promise<unknown>) => async (request: Request, { params }: { params: Promise<P> }) => {
  if (request.method !== 'GET') {
    const origin = validateMutationOrigin(request);
    if (!origin.valid) return origin.errorResponse!;
  }
  const me = await chatUser();
  if (!me) return fail('Sign in first.', 401);
  if (me.guest && request.method !== 'GET') return fail('Make an account to write to people.', 403);
  try {
    const answer = await run({ me, params: await params, request, query: new URL(request.url).searchParams });
    return answer instanceof Response ? answer : NextResponse.json(answer, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof ChatError) return fail(error.message, error.status);
    if (error instanceof MessagingRateLimitError) return fail('Slow down a little, then try again.', 429, { 'Retry-After': String(error.retryAfterSeconds) });
    if (error instanceof MessagingValidationError || error instanceof z.ZodError) return fail('That can’t be sent like this.', 400);
    console.error('[chat] failed', error);
    return fail('That didn’t work. Try again.', 500);
  }
};
export const body = async <T>(request: Request, schema: z.ZodType<T>): Promise<T> => schema.parse(await request.json().catch(() => null));
