import { chatRoute } from '@/src/app/api/chat/handle';
import { receive } from '@/src/modules/messaging/server/chat/files';
import { fileInput } from '@/src/modules/messaging/server/chat/input';
import { ChatError } from '@/src/modules/messaging/server/chat/people';

export const dynamic = 'force-dynamic';

/** One file, or one part of a large one: see `receive`. */
export const POST = chatRoute<{ id: string }>(async ({ me, params, request, query }) => {
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!form || !(file instanceof Blob)) throw new ChatError('That file didn’t go through. Try again.');
  const { bytes: size, ...facts } = fileInput.parse({ ...Object.fromEntries([...form].filter(([name]) => name !== 'file')), ...Object.fromEntries(query) });
  return receive(me, params.id, { ...facts, size, bytes: Buffer.from(await file.arrayBuffer()) });
});
