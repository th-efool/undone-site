import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { CHAT_LIMITS } from '@/src/modules/messaging/shared/chat';
import { isAdmin, type Chat, type Me } from './access';
import { service } from './messages';
import { ChatError, type Tx } from './people';

export const active = { leftAt: null };
export const FULL = `A group has room for ${CHAT_LIMITS.members} people.`;
export const only = (yes: boolean, why = 'Only the people who run this group can do that.') => { if (!yes) throw new ChatError(why, 403); };
/** Something about the group itself changed: its shape for `sync`, and old live connections of people who left. */
export const reshape = (tx: Tx, chat: Pick<Chat, 'conversationId'>, data: Prisma.ConversationUpdateInput = {}) => tx.conversation.update({ where: { id: chat.conversationId! }, data: { ...data, accessGeneration: { increment: 1 } } });

/** Lets people in, and out of whatever they were waiting in. They see what is said from here on. */
export async function letIn(tx: Tx, chat: { id: string; conversationId: string }, userIds: string[]) {
  // Holding the chat's row, so that two people cannot take the last place.
  const { messageCounter: from } = await tx.channel.update({ where: { id: chat.id }, data: { updatedAt: new Date() }, select: { messageCounter: true } });
  const { conversationId } = chat;
  if ((await tx.conversationParticipant.count({ where: { conversationId, ...active } })) + userIds.length > CHAT_LIMITS.members) throw new ChatError(FULL, 409);
  const place = { role: 'MEMBER', joinedAt: new Date(), leftAt: null, removedAt: null, historyVisibleFromSequence: from };
  await tx.conversationParticipant.updateMany({ where: { conversationId, userId: { in: userIds }, leftAt: { not: null } }, data: place });
  await tx.conversationParticipant.createMany({ data: userIds.map((userId) => ({ conversationId, userId, ...place })), skipDuplicates: true });
  await tx.conversationJoinRequest.deleteMany({ where: { conversationId, userId: { in: userIds } } });
  await settleInvites(tx, { conversationId, inviteeId: { in: userIds } }, 'ACCEPTED');
  // Coming in after all takes back an earlier no.
  await tx.conversationInvitation.deleteMany({ where: { conversationId, inviteeId: { in: userIds }, status: 'DECLINED' } });
  await reshape(tx, chat);
}
/** An offer to run the group is an invitation with the state `OWNER`. It ends when either of the two goes. */
export const endOffers = (tx: Tx, conversationId: string, userId?: string) =>
  tx.conversationInvitation.deleteMany({ where: { conversationId, status: 'OWNER', ...(userId && { OR: [{ inviterId: userId }, { inviteeId: userId }] }) } });
/** Only one invitation of each state is kept per person, so the older one makes room. */
export async function settleInvites(tx: Tx, where: Prisma.ConversationInvitationWhereInput, status: 'ACCEPTED' | 'DECLINED' | 'REVOKED') {
  const waiting = await tx.conversationInvitation.findMany({ where: { ...where, status: 'PENDING' }, select: { id: true, conversationId: true, inviteeId: true } });
  if (!waiting.length) return;
  await tx.conversationInvitation.deleteMany({ where: { status, OR: waiting.map(({ conversationId, inviteeId }) => ({ conversationId, inviteeId })) } });
  await tx.conversationInvitation.updateMany({ where: { id: { in: waiting.map(({ id }) => id) } }, data: { status } });
}

export async function answerJoin(me: Me, chat: Chat, userId: string, accept: boolean) {
  only(chat.kind === 'GROUP' && isAdmin(chat));
  const conversationId = chat.conversationId!;
  await prisma.$transaction(async (tx) => {
    // Answered by somebody else already, or taken back.
    if (!(await tx.conversationJoinRequest.deleteMany({ where: { conversationId, userId } })).count) return;
    if (!accept) { await reshape(tx, chat); return; }
    await letIn(tx, { id: chat.id, conversationId }, [userId]);
    await tx.conversation.update({ where: { id: conversationId }, data: { inviteUses: { increment: 1 } } });
    await service(tx, chat.id, me.id, { what: 'added', whom: [userId] });
  });
}
