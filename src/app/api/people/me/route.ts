import { z } from 'zod';
import { loadMySettings, saveMySettings } from '@/src/modules/social/server/profile';
import { AUDIENCES, LIMITS, PARTS, type MyProfilePatch } from '@/src/modules/social/shared/people';
import { claimName } from '../names';
import { LIMIT, answer, notTooOften, read } from '../respond';

export const dynamic = 'force-dynamic';

const schema: z.ZodType<MyProfilePatch> = z.strictObject({
  name: z.string().trim().min(1).max(LIMITS.name),
  bio: z.string().trim().max(LIMITS.bio),
  username: z.string().max(64),
  open: z.boolean(),
  findable: z.boolean(),
  privacy: z.partialRecord(z.enum(PARTS), z.enum(AUDIENCES)),
  askMe: z.array(z.string().trim().max(LIMITS.askMeLength)).max(LIMITS.askMe),
  pinned: z.array(z.string().max(64)).max(LIMITS.pinned),
  newLink: z.literal(true),
}).partial();

export const GET = () => answer(({ id }) => loadMySettings(id));

export async function PATCH(request: Request) {
  return answer(async ({ id }) => {
    const { username, ...rest } = await read(request, schema);
    await notTooOften(id, LIMIT.save);
    // First, because it is the one that somebody else can win.
    if (username !== undefined) await claimName(id, username);
    return saveMySettings(id, rest);
  }, { changes: request });
}
