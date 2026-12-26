import { readPreview } from '@/src/modules/notes/server/sharing/sharing';
import { look, picture } from '../../respond';

export const dynamic = 'force-dynamic';

export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) => look(async (me) => {
  const found = await readPreview(me, (await params).id);
  return found && picture(request, { type: found.type, bytes: found.bytes.length, body: new Uint8Array(found.bytes), tag: new URL(request.url).searchParams.get('v')?.replace(/\D/g, '') || 'now' });
});
