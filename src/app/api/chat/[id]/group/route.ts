import { body, chatRoute } from '@/src/app/api/chat/handle';
import { removeLearner } from '@/src/modules/cohort/server/cohort/enrolment.service';
import { enter } from '@/src/modules/messaging/server/chat/access';
import { loadDetails } from '@/src/modules/messaging/server/chat/details';
import { ChatError } from '@/src/modules/messaging/server/chat/people';
import { runGroup } from '@/src/modules/messaging/server/chat/groups';
import { groupInput } from '@/src/modules/messaging/server/chat/input';

export const dynamic = 'force-dynamic';

export const POST = chatRoute<{ id: string }>(async ({ me, params, request }) => {
  const input = await body(request, groupInput);
  if (input.action === 'remove') {
    // The people in a cohort's chat are its learners, so taking one out is the cohort's to do.
    const chat = await enter(me, params.id);
    if (chat.cohortId) {
      if (!(await removeLearner(me.id, chat.cohortId, input.userId))) throw new ChatError('Only the people who run this cohort can do that.', 403);
      return { details: await loadDetails(me, chat) };
    }
  }
  return runGroup(me, params.id, input);
});
