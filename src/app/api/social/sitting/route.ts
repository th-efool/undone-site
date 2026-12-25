import { after, NextResponse } from 'next/server';
import { z } from 'zod';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { ChunkProgressService } from '@/src/modules/cohort/server/progress/chunkProgress.service';
import { leftSchema } from '@/src/modules/cohort/server/progress/watched';
import { socialUser, timeZoneOf } from '@/src/modules/social/server/session';
import { sit, standUp } from '@/src/modules/social/server/sitting';

export const dynamic = 'force-dynamic';

const schema = z.object({ leaving: z.boolean().optional(), left: leftSchema });

/** The player's sign of life, and its goodbye. Pieces they left before the end ride along. */
export async function POST(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await socialUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'That didn’t work.' }, { status: 400 });
  const { left } = parsed.data;
  // The guest account is many people at once: what one of them left says nothing about the next.
  if (left?.length && !user.guest) {
    after(() => ChunkProgressService.recordLeft(user.id, left).catch((error) => console.error('[progress] left pieces were not saved', error)));
  }
  try {
    await (parsed.data.leaving ? standUp(user.id) : sit(user.id, await timeZoneOf()));
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('[social] sitting failed', error);
    return NextResponse.json({ error: 'That didn’t work.' }, { status: 500 });
  }
}
