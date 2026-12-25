import 'server-only';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { chatUnder, directKey, savedKey } from '@/src/server/infrastructure/db/postgres/repositories/chatCards.repo';
import type { ChatRow, OpenWho } from '@/src/modules/messaging/shared/chat';
import { rateLimiterService } from '../messaging/rate-limiter.service';
import { enter, type Me } from './access';
import { ChatError, tiesWith } from './people';
import { toRow } from './rows';

/** Finds or makes my chat with somebody, or with myself. Until somebody writes, it is on nobody's list. A cohort's chat is only found. */
export async function openChat(me: Me, who: OpenWho): Promise<{ chat: ChatRow }> {
  if ('cohortId' in who) {
    const channel = await prisma.channel.findFirst({ where: { community: { cohortId: who.cohortId, chatEnabled: true } }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    if (!channel) throw new ChatError('There is no chat here.', 404);
    return { chat: await toRow(me, await enter(me, channel.id)) };
  }
  const other = 'saved' in who || who.userId === me.id ? null : who.userId;
  const key = other ? directKey(me.id, other) : savedKey(me.id);
  if (!(await prisma.conversation.count({ where: { directKey: key } }))) {
    if (other) {
      const [person, ties] = await Promise.all([prisma.user.findUnique({ where: { id: other }, select: { email: true, username: true } }), tiesWith(me.id, [other])]);
      // Being blocked looks like nobody being there.
      if (!person || ties.get(other)!.blockedMe) throw new ChatError('We couldn’t find them.', 404);
      if (ties.get(other)!.blocked) throw new ChatError('You blocked them. Unblock them to write.', 403);
      if (isSharedGuestAccount(person)) throw new ChatError('Many people share that account. Nobody would read it.', 403);
    }
    await rateLimiterService.enforce(`chat:open:${me.id}`, 60, 3600);
  }
  const id = await prisma.$transaction((tx) => chatUnder(tx, key, other ? [me.id, other] : [me.id]));
  return { chat: await toRow(me, await enter(me, id)) };
}
