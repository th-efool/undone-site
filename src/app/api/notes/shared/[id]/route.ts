import { z } from 'zod';
import { readShared, saveContent, setAudience } from '@/src/modules/notes/server/sharing/sharing';
import { SHARE_LIMITS, contentSchema } from '@/src/modules/notes/shared/sharing';
import { siteOrigin } from '@/src/server/infrastructure/mcp/siteOrigin';
import { notTooOften } from '@/src/app/api/people/respond';
import { change, look, read } from '../respond';

export const dynamic = 'force-dynamic';

type At = { params: Promise<{ id: string }> };
const audience = z.object({ open: z.boolean().optional(), email: z.object({ address: z.string().trim().toLowerCase().max(254).pipe(z.email()), canEdit: z.boolean().nullable() }).optional(), person: z.object({ id: z.string().min(1).max(100), canEdit: z.boolean().nullable() }).optional(), cohorts: z.array(z.string().min(1).max(100)).max(200).optional() });

export const GET = (_request: Request, { params }: At) => look(async (me) => readShared(me, (await params).id));
/** The note itself, sent from its owner's device. */
export const PUT = (request: Request, { params }: At) => change(request, 'content', async (me) => saveContent(me, (await params).id, await read(request, contentSchema, SHARE_LIMITS.contentBytes)));
/** Who may read it. */
export const PATCH = (request: Request, { params }: At) => change(request, 'act', async (me) => {
  const who = await read(request, audience);
  // These go to people who did not ask for them.
  if (who.email && who.email.canEdit !== null) await notTooOften(me.id, ['note-email', 40, 86_400]);
  return setAudience(me, (await params).id, who, siteOrigin(request));
});
export const DELETE = (request: Request, { params }: At) => change(request, 'act', async (me) => setAudience(me, (await params).id, { open: false, cohorts: [] }));
