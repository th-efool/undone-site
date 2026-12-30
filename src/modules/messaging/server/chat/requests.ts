import 'server-only';
import { SHARED_GUEST_EMAILS } from '@/src/server/infrastructure/auth/guestAccount';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import type { Answered, ChatRequest, FreshFriend, RequestAnswer } from '@/src/modules/messaging/shared/chat';
import { asksMe, enter, isAdmin, type Chat, type Me } from './access';
import { answerJoin, letIn, reshape, settleInvites } from './members';
import { service } from './messages';
import { ChatError, block, mutualWith, personSelect, presence, tiesWith, toPerson } from './people';
import { toRow, toRows } from './rows';

const withMutual = async (me: Me, asks: Omit<ChatRequest, 'mutual'>[]): Promise<ChatRequest[]> => {
  const known = await mutualWith(me.id, [...new Set(asks.map(({ person }) => person.id))]);
  return asks.map((ask) => ({ ...ask, mutual: known.get(ask.person.id)?.length ?? 0 }));
};

/** People who want into groups I run. */
export async function joinRequests(me: Me, chats: Chat[]): Promise<ChatRequest[]> {
  const mine = new Map(chats.filter((chat) => chat.kind === 'GROUP' && isAdmin(chat)).map((chat) => [chat.conversationId!, chat]));
  if (!mine.size) return [];
  const rows = await prisma.conversationJoinRequest.findMany({ where: { conversationId: { in: [...mine.keys()] } }, orderBy: { createdAt: 'desc' }, take: 100, include: { user: { select: personSelect } } });
  return withMutual(me, rows.map(({ conversationId, user, createdAt }) => ({ kind: 'JOIN', id: mine.get(conversationId)!.id, person: toPerson(user), text: mine.get(conversationId)!.title ?? 'Group', at: createdAt.toISOString() })));
}

/** Everybody who waits for my answer, newest first. `chats` are all of mine. */
export async function requestsFor(me: Me, chats: Chat[]): Promise<ChatRequest[]> {
  const asking = chats.filter((chat) => asksMe(chat) && !chat.declinedAt && !chat.blocked && !chat.blockedMe);
  const [rows, invites, joins] = await Promise.all([
    toRows(me, asking),
    prisma.conversationInvitation.findMany({
      where: { inviteeId: me.id, status: { in: ['PENDING', 'OWNER'] }, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }], inviter: { blockedUsers: { none: { blockedId: me.id } }, blockedByUsers: { none: { blockerId: me.id } } } },
      orderBy: { createdAt: 'desc' }, take: 50, include: { inviter: { select: personSelect }, conversation: { select: { title: true } } },
    }),
    joinRequests(me, chats),
  ]);
  const asks = await withMutual(me, [
    ...rows.flatMap(({ id, person, last }) => (person && last ? [{ kind: 'CHAT' as const, id, person: { id: person.id, name: person.name, fullName: person.fullName, username: person.username, image: person.image }, text: last.text, at: last.at }] : [])),
    ...invites.map(({ id, status, inviter, conversation, createdAt }) => ({ kind: status === 'OWNER' ? 'OWNER' as const : 'GROUP' as const, id, person: toPerson(inviter), text: conversation.title ?? 'Group', at: createdAt.toISOString() })),
  ]);
  return [...asks, ...joins].sort((a, b) => b.at.localeCompare(a.at));
}

/** Friends I have no words with yet. */
export async function freshFriends(me: Me, chats: Chat[]): Promise<FreshFriend[]> {
  const talked = chats.flatMap(({ other, counter }) => (other && counter > 0 ? other : []));
  const who = { select: { ...personSelect, email: true, socialProfile: { select: { hereAt: true, privacy: true } } } };
  const rows = await prisma.friendship.findMany({
    where: { acceptedAt: { not: null }, OR: [{ lowId: me.id, highId: { notIn: talked } }, { highId: me.id, lowId: { notIn: talked } }] }, orderBy: { acceptedAt: 'desc' }, take: 50, select: { lowId: true, highId: true, acceptedAt: true, low: who, high: who },
  });
  const friends = rows.map((row) => ({ user: row.lowId === me.id ? row.high : row.low, since: row.acceptedAt! })).filter(({ user }) => !(SHARED_GUEST_EMAILS as readonly (string | null)[]).includes(user.email));
  const ties = await tiesWith(me.id, friends.map(({ user }) => user.id));
  return friends.filter(({ user }) => !ties.get(user.id)!.blocked && !ties.get(user.id)!.blockedMe)
    .map(({ user, since }) => ({ person: { ...toPerson(user), ...presence(ties.get(user.id), user.socialProfile) }, since: since.toISOString() }));
}

export async function answerRequest(me: Me, id: string, { kind, userId, answer }: RequestAnswer): Promise<Answered> {
  const yes = answer === 'accept';
  if (kind === 'GROUP') return answerInvite(me, id, answer);
  if (kind === 'OWNER') return answerOffer(me, id, yes);
  const chat = await enter(me, id);
  if (kind === 'JOIN') {
    if (!userId) throw new ChatError('Who is it about?');
    await answerJoin(me, chat, userId, yes);
    if (answer === 'block') await prisma.$transaction((tx) => block(tx, me.id, userId));
    return { chat: yes ? await toRow(me, await enter(me, id)) : null };
  }
  if (asksMe(chat)) await prisma.$transaction(async (tx) => {
    // The one who asked never learns of a no.
    await tx.conversation.update({ where: { id: chat.conversationId! }, data: yes ? { askedId: null, declinedAt: null } : { declinedAt: new Date() } });
    if (yes) await tx.channel.update({ where: { id }, data: { updatedAt: new Date() } });
    if (answer === 'block') await block(tx, me.id, chat.other!);
  });
  return { chat: yes ? await toRow(me, await enter(me, id)) : null };
}

async function answerInvite(me: Me, id: string, answer: RequestAnswer['answer']): Promise<Answered> {
  const invitation = await prisma.conversationInvitation.findFirst({ where: { id, inviteeId: me.id }, include: { conversation: { select: { channel: { select: { id: true } } } } } });
  const chatId = invitation?.conversation.channel?.id;
  if (!invitation || !chatId) throw new ChatError('That invitation is over.', 404);
  const { conversationId } = invitation;
  if (answer !== 'accept') {
    await prisma.$transaction(async (tx) => {
      await settleInvites(tx, { id }, 'DECLINED');
      if (answer === 'block') await block(tx, me.id, invitation.inviterId);
    });
    return { chat: null };
  }
  const waits = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM channels WHERE id = ${chatId} FOR UPDATE`;
    if (await tx.conversationParticipant.count({ where: { conversationId, userId: me.id, leftAt: null } })) return false;
    const { status, expiresAt } = await tx.conversationInvitation.findUniqueOrThrow({ where: { id }, select: { status: true, expiresAt: true } });
    if (status !== 'PENDING' || (expiresAt && expiresAt < new Date())) throw new ChatError('That invitation is over.', 409);
    // A group that asks first at its door asks first for whoever a plain member brings, too.
    const { inviteCode, inviteApproval, participants } = await tx.conversation.findUniqueOrThrow({ where: { id: conversationId }, select: { inviteCode: true, inviteApproval: true, participants: { where: { userId: invitation.inviterId, leftAt: null, role: { not: 'MEMBER' } }, select: { userId: true } } } });
    if (inviteCode && inviteApproval && !participants.length) {
      await tx.conversationJoinRequest.createMany({ data: { conversationId, userId: me.id }, skipDuplicates: true });
      await settleInvites(tx, { id }, 'ACCEPTED');
      await reshape(tx, { conversationId });
      return true;
    }
    await letIn(tx, { id: chatId, conversationId }, [me.id]);
    await service(tx, chatId, me.id, { what: 'joined' });
    return false;
  });
  return waits ? { chat: null, waits } : { chat: await toRow(me, await enter(me, chatId)) };
}

/** Whether I take over a group. Whoever offered it runs it until then, and stays an admin. */
async function answerOffer(me: Me, id: string, yes: boolean): Promise<Answered> {
  const over = new ChatError('That offer is over.', 409);
  const offer = await prisma.conversationInvitation.findFirst({ where: { id, inviteeId: me.id, status: 'OWNER' }, include: { conversation: { select: { channel: { select: { id: true } } } } } });
  const chatId = offer?.conversation.channel?.id;
  if (!offer || !chatId) throw over;
  const { conversationId, inviterId, expiresAt } = offer;
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM channels WHERE id = ${chatId} FOR UPDATE`;
    const { count } = await tx.conversationInvitation.deleteMany({ where: { id, status: 'OWNER' } });
    if (!yes) return;
    if (!count || (expiresAt && expiresAt < new Date())) throw over;
    const change = (userId: string, was: object, role: string) => tx.conversationParticipant.updateMany({ where: { conversationId, userId, leftAt: null, ...was }, data: { role } });
    if (!(await change(inviterId, { role: 'OWNER' }, 'ADMIN')).count || !(await change(me.id, {}, 'OWNER')).count) throw over;
    await service(tx, chatId, inviterId, { what: 'owner', whom: [me.id] });
    await reshape(tx, { conversationId });
  });
  return { chat: yes ? await toRow(me, await enter(me, chatId)) : null };
}
