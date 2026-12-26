import { Readable } from 'node:stream';
import { addPicture, readPicture, SharingError } from '@/src/modules/notes/server/sharing/sharing';
import { PICTURE_HASH, SHARE_LIMITS } from '@/src/modules/notes/shared/sharing';
import { bytesOf, change, look, picture } from '../../../respond';

export const dynamic = 'force-dynamic';

type At = { params: Promise<{ id: string; hash: string }> };

export const GET = (request: Request, { params }: At) => look(async (me) => {
  const { id, hash } = await params;
  const found = PICTURE_HASH.test(hash) ? await readPicture(me, id, hash) : null;
  return found && picture(request, { ...found, body: Readable.toWeb(found.stream) as ReadableStream, tag: hash });
});
/** The bytes are the body. `hash` names the picture on its owner's device, before it was made smaller. */
export const POST = (request: Request, { params }: At) => change(request, 'picture', async (me) => {
  const { id, hash } = await params;
  if (!PICTURE_HASH.test(hash)) throw new SharingError('That didn’t work. Try again.');
  return addPicture(me, id, hash, await bytesOf(request, SHARE_LIMITS.pictureBytes));
});
