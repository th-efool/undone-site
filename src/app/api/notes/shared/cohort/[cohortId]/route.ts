import { z } from 'zod';
import { listArchives } from '@/src/modules/notes/server/sharing/sharing';
import { notTooOften } from '@/src/app/api/people/respond';
import { lookIn } from '../../respond';

export const dynamic = 'force-dynamic';

const query = z.object({
  sort: z.enum(['newest', 'saved']).catch('newest'), q: z.string().trim().max(100).catch(''), mine: z.literal('1').transform(() => true).catch(false), page: z.coerce.number().int().min(0).max(1000).catch(0),
});
/** `?sort=newest|saved&q=&mine=1&page=0` */
export const GET = (request: Request, { params }: { params: Promise<{ cohortId: string }> }) => lookIn(async (me) => {
  await notTooOften(me.id, ['notes-archives', 180, 60]);
  return listArchives(me, (await params).cohortId, query.parse(Object.fromEntries(new URL(request.url).searchParams)));
});
