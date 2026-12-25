import { SocialError } from '@/src/modules/social/server/people';
import { PHOTO_BYTES, savePhoto, wearPhoto } from '@/src/modules/social/server/photos';
import { LIMIT, answer, notTooOften } from '../respond';

export const dynamic = 'force-dynamic';

/** One square picture in a form. `?for=group` only stores it and says where; without it, it becomes my photo. Both answer `{ url }`. */
export async function POST(request: Request) {
  return answer(async ({ id }) => {
    if (Number(request.headers.get('content-length')) > PHOTO_BYTES + 10_000) throw new SocialError('That picture is too large.', 413);
    const form = await request.formData().catch(() => null);
    const file = form && [...form.values()].find((value) => value instanceof File);
    if (!file) throw new SocialError('Pick a picture first.');
    await notTooOften(id, LIMIT.photo);
    const url = await savePhoto(id, Buffer.from(await file.arrayBuffer()));
    if (new URL(request.url).searchParams.get('for') !== 'group') await wearPhoto(id, url);
    return { url };
  }, { changes: request });
}

export async function DELETE(request: Request) {
  return answer(async ({ id }) => {
    await wearPhoto(id, null);
    return { url: null };
  }, { changes: request });
}
