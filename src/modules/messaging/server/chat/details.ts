import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { CHAT_LIMITS, type ChatDetails, type ChatPerson, type GroupMember, type Role } from '@/src/modules/messaging/shared/chat';
import { allows, enter, isAdmin, type Chat, type Me } from './access';
import { ChatError, mutualWith, peopleById, personSelect, presence, tiesWith, toPerson } from './people';
import { joinRequests } from './requests';
import { toRow } from './rows';
import { shelfWhere } from './shelf';
import { loadMessages, toMessages, visible } from './view';

const RANK: Role[] = ['OWNER', 'ADMIN', 'MEMBER'];

async function membersOf(me: Me, chat: Chat): Promise<GroupMember[]> {
  if (chat.kind !== 'GROUP' && chat.kind !== 'COHORT') return [];
  const select = { user: { select: { ...personSelect, socialProfile: { select: { hereAt: true, privacy: true } } } } };
  const rows = chat.cohortId
    ? (await prisma.cohortMember.findMany({ where: { cohortId: chat.cohortId }, orderBy: { joinedAt: 'asc' }, take: CHAT_LIMITS.members, select: { role: true, cohort: { select: { creatorId: true } }, ...select } })).map(({ role, user, cohort }) => ({ user, role: (user.id === cohort.creatorId ? 'OWNER' : role === 'EXPLORER' ? 'MEMBER' : 'ADMIN') as Role }))
    : (await prisma.conversationParticipant.findMany({ where: { conversationId: chat.conversationId!, leftAt: null }, orderBy: { joinedAt: 'asc' }, select: { role: true, ...select } })).map(({ role, user }) => ({ user, role: role as Role }));
  const ties = await tiesWith(me.id, rows.map(({ user }) => user.id));
  return rows
    .map(({ user, role }) => ({ person: toPerson(user), role, friend: ties.get(user.id)!.friend, ...(user.id === me.id ? { here: true, lastHere: null } : presence(ties.get(user.id), user.socialProfile)) }))
    .sort((a, b) => Number(b.here) - Number(a.here) || RANK.indexOf(a.role) - RANK.indexOf(b.role) || a.person.fullName.localeCompare(b.person.fullName));
}

async function mutual(me: Me, chat: Chat): Promise<ChatDetails['mutual']> {
  const ids = chat.other ? (await mutualWith(me.id, [chat.other])).get(chat.other) ?? [] : [];
  return { people: [...(await peopleById(ids.slice(0, 3))).values()], total: ids.length };
}

export async function loadDetails(me: Me, chat: Chat): Promise<ChatDetails> {
  const shelf = shelfWhere(me, chat);
  const group = chat.kind === 'GROUP';
  const [row, members, pins, known, link, joining, scheduled, media, files, voice, links] = await Promise.all([
    toRow(me, chat), membersOf(me, chat),
    loadMessages(me, { where: { ...visible(me, chat), isPinned: true, deletedAt: null }, orderBy: { messageSequence: 'desc' } }).then((rows) => toMessages(me, chat, rows)),
    mutual(me, chat),
    group && (isAdmin(chat) || allows(chat, 'add')) ? prisma.conversation.findUnique({ where: { id: chat.conversationId! }, select: { inviteCode: true, inviteExpiresAt: true, inviteMaxUses: true, inviteUses: true, inviteApproval: true } }) : null,
    group && isAdmin(chat) ? joinRequests(me, [chat]) : [],
    prisma.scheduledMessage.findMany({ where: { channelId: chat.id, authorId: me.id }, orderBy: { sendAt: 'asc' } }),
    prisma.chatAttachment.count({ where: { ...shelf.media, message: shelf.messages } }), prisma.chatAttachment.count({ where: { ...shelf.files, message: shelf.messages } }),
    prisma.message.count({ where: { ...shelf.messages, kind: 'VOICE' } }), prisma.message.count({ where: { ...shelf.messages, ...shelf.links } }),
  ]);
  return {
    chat: row, about: chat.about, myRole: chat.role, rules: chat.rules, members, pins, mutual: known, joining, counts: { media, files, links, voice },
    link: link?.inviteCode ? { code: link.inviteCode, expiresAt: link.inviteExpiresAt?.toISOString() ?? null, maxUses: link.inviteMaxUses, uses: link.inviteUses, approval: link.inviteApproval } : null,
    scheduled: scheduled.map(({ id, content, sendAt }) => ({ id, text: content, sendAt: sendAt.toISOString() })), createdAt: chat.createdAt.toISOString(),
  };
}

/** Who has read a message of mine, in groups small enough for that to mean something. When exactly is not kept. */
export async function seenBy(me: Me, chatId: string, messageId: string): Promise<{ people: { person: ChatPerson; at: string | null }[] }> {
  const chat = await enter(me, chatId);
  const message = await prisma.message.findFirst({ where: { ...visible(me, chat), id: messageId, authorId: me.id, deletedAt: null }, select: { messageSequence: true, createdAt: true } });
  if (!message) throw new ChatError('You can only see that for your own messages.', 403);
  if (chat.kind !== 'GROUP' || Date.now() - message.createdAt.getTime() > CHAT_LIMITS.seenByDays * 86_400_000) return { people: [] };
  const inside = { some: { conversationId: chat.conversationId!, leftAt: null } };
  if ((await prisma.conversationParticipant.count({ where: inside.some })) > CHAT_LIMITS.seenByMembers) return { people: [] };
  const rows = await prisma.channelUserState.findMany({ where: { channelId: chatId, userId: { not: me.id }, lastReadSequence: { gte: message.messageSequence }, user: { conversationMemberships: inside } }, select: { user: { select: personSelect } } });
  return { people: rows.map(({ user }) => ({ person: toPerson(user), at: null })) };
}
