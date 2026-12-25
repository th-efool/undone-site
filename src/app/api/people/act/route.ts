import { z } from 'zod';
import { actOnPerson } from '@/src/modules/social/server/follows';
import { badgesSeen } from '@/src/modules/social/server/profile';
import { REPORT_REASONS, type PeopleAction, type ReportReason } from '@/src/modules/social/shared/people';
import { LIMIT, answer, notTooOften, read } from '../respond';

export const dynamic = 'force-dynamic';

const userId = z.string().trim().min(1).max(128);
const schema: z.ZodType<PeopleAction> = z.discriminatedUnion('action', [
  z.object({ action: z.literal('follow'), userId }),
  z.object({ action: z.literal('unfollow'), userId }),
  z.object({ action: z.literal('accept'), userId, back: z.boolean() }),
  z.object({ action: z.literal('decline'), userId }),
  z.object({ action: z.literal('remove-follower'), userId }),
  z.object({ action: z.literal('block'), userId }),
  z.object({ action: z.literal('unblock'), userId }),
  z.object({ action: z.literal('report'), userId, reason: z.enum(Object.keys(REPORT_REASONS) as [ReportReason]), details: z.string().max(1000).optional(), block: z.boolean().optional() }),
  z.object({ action: z.literal('badges-seen') }),
]);

export async function POST(request: Request) {
  return answer(async ({ id }) => {
    const input = await read(request, schema);
    if (input.action === 'badges-seen') {
      await badgesSeen(id);
      return { tie: 'me', followsMe: false, asksMe: false };
    }
    await notTooOften(id, input.action === 'follow' ? LIMIT.follow : input.action === 'report' ? LIMIT.report : LIMIT.act);
    return actOnPerson(id, input);
  }, { changes: request });
}
