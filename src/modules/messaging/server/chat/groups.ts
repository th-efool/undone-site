import 'server-only';
import { randomBytes } from 'node:crypto';
import { SHARED_GUEST_EMAILS } from '@/src/server/infrastructure/auth/guestAccount';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { CHAT_LIMITS, DEFAULT_RULES, type ChatDetails, type ChatPerson, type ChatRow, type GroupAction, type GroupPreview, type NewGroup } from '@/src/modules/messaging/shared/chat';
import { rateLimiterService } from '../messaging/rate-limiter.service';
import { allows, enter, isAdmin, mayTouch, type Chat, type Me } from './access';
import { dropLater } from './actions';
import { loadDetails } from './details';
import { FULL, active, answerJoin, endOffers, letIn, only, reshape, settleInvites } from './members';
import { service } from './messages';
import { leaveNote } from './notify';
import { ChatError, peopleById, personSelect, tiesWith, toPerson, type Tx } from './people';
import { toRow } from './rows';

const DAY = 86_400_000;
const INVITED_FOR = 7 * DAY;
/** People one person can ask into groups in a day, and how long a "No, thanks" holds for that group. */
const INVITES_A_DAY = 200;
const NO_FOR = 30 * DAY;
/** Pictures come from our own upload, never from somewhere else. */
const checkPhoto = (photo: string | null | undefined) => { if (photo && !photo.startsWith('/api/people/photo/')) throw new ChatError('Pick the picture again.'); };
const checkTitle = (title: string) => {
  const clean = title.replace(/\s+/g, ' ').trim();
  if (!clean || clean.length > CHAT_LIMITS.title) throw new ChatError(clean ? 'That name is too long.' : 'The group needs a name.');
  return clean;
};
const ENOUGH = 'That’s enough invitations for one day. Come back tomorrow.';
/** Everybody is asked, friends too. Somebody blocked, either way, taken out of the group before, or who said no lately, is left out without a word, and it looks like asking. */
async function sortOut(me: Me, ids: string[], out: Set<string> = new Set()) {
  const people = await prisma.user.findMany({ where: { id: { in: ids.filter((id) => id !== me.id) }, NOT: { email: { in: [...SHARED_GUEST_EMAILS] } } }, select: personSelect });
  const ties = await tiesWith(me.id, people.map(({ id }) => id));
  const shut = ({ id }: { id: string }) => ties.get(id)!.blocked || ties.get(id)!.blockedMe || out.has(id);
  const ask = people.filter((one) => !shut(one)).map(({ id }) => id);
  const asked = await prisma.conversationInvitation.count({ where: { inviterId: me.id, status: { not: 'OWNER' }, createdAt: { gt: new Date(Date.now() - DAY) } } });
  return { ask, invited: people.map(toPerson), tooMany: asked + ask.length > INVITES_A_DAY };
}

const invite = async (tx: Tx, me: Me, conversationId: string, ids: string[]) => {
  const again = { inviterId: me.id, expiresAt: new Date(Date.now() + INVITED_FOR) };
  await tx.conversationInvitation.updateMany({ where: { conversationId, inviteeId: { in: ids }, status: 'PENDING' }, data: again });
  await tx.conversationInvitation.createMany({ data: ids.map((inviteeId) => ({ conversationId, inviteeId, ...again })), skipDuplicates: true });
};
async function tellInvited(me: Me, chatId: string, title: string, ids: string[]) {
  if (!ids.length) return;
  const name = (await peopleById([me.id])).get(me.id)!.name;
  leaveNote(chatId, ids, { type: 'group_invitation', title: `${name} asks you into ${title}`, body: 'Have a look, and come in if you like.', actorId: me.id });
}

export async function newGroup(me: Me, { clientId, title: wanted, people, place, photo, rules }: NewGroup): Promise<{ chat: ChatRow; invited: ChatPerson[] }> {
  const title = checkTitle(wanted);
  checkPhoto(photo);
  if (people.length >= CHAT_LIMITS.members) throw new ChatError(FULL);
  const once = { actorId: me.id, operation: 'new_group', scope: 'chat', requestId: clientId };
  const known = async () => (await prisma.messagingRequest.findUnique({ where: { actorId_operation_scope_requestId: once }, select: { response: true } }))?.response as { chatId: string } | undefined;
  const { ask, invited, tooMany } = await sortOut(me, people);
  let chatId = (await known())?.chatId;
  if (!chatId) {
    if (tooMany) throw new ChatError(ENOUGH, 429);
    await rateLimiterService.enforce(`chat:group:${me.id}`, 10, 3600);
    try {
      chatId = await prisma.$transaction(async (tx) => {
        const { id: conversationId } = await tx.conversation.create({
          data: { kind: 'GROUP', title, creatorId: me.id, photo, place, rules: { ...DEFAULT_RULES, ...rules }, participants: { create: { userId: me.id, role: 'OWNER' } } },
        });
        const { id } = await tx.channel.create({ data: { name: title, conversationId } });
        await tx.messagingRequest.create({ data: { ...once, payloadHash: '', response: { chatId: id } } });
        await service(tx, id, me.id, { what: 'made', text: title });
        await invite(tx, me, conversationId, ask);
        return id;
      });
    } catch (error) {
      chatId = (error as { code?: string }).code === 'P2002' ? (await known())?.chatId : undefined;
      if (!chatId) throw error;
    }
    await tellInvited(me, chatId, title, ask);
  }
  return { chat: await toRow(me, await enter(me, chatId)), invited };
}

/** Everybody goes, and what was said and sent goes with them. */
async function end(tx: Tx, chat: Chat): Promise<string[]> {
  const conversationId = chat.conversationId!;
  const files = await tx.chatAttachment.findMany({ where: { channelId: chat.id }, select: { storageKey: true } });
  await tx.chatAttachment.deleteMany({ where: { channelId: chat.id } });
  await tx.message.deleteMany({ where: { channelId: chat.id } });
  await tx.scheduledMessage.deleteMany({ where: { channelId: chat.id } });
  await tx.conversationJoinRequest.deleteMany({ where: { conversationId } });
  await settleInvites(tx, { conversationId }, 'REVOKED');
  await endOffers(tx, conversationId);
  await tx.conversationParticipant.updateMany({ where: { conversationId, ...active }, data: { leftAt: new Date() } });
  await reshape(tx, chat, { inviteCode: null, photo: null, about: null });
  return files.map(({ storageKey }) => storageKey);
}

export async function runGroup(me: Me, chatId: string, input: GroupAction): Promise<{ details: ChatDetails | null }> {
  const chat = await enter(me, chatId);
  if (chat.kind !== 'GROUP') throw new ChatError('That only works in a group.');
  const conversationId = chat.conversationId!;
  const member = async (userId: string) => {
    const one = await prisma.conversationParticipant.findFirst({ where: { conversationId, userId, ...active }, select: { role: true } });
    if (!one) throw new ChatError('They are not in this group any more.', 404);
    return one.role;
  };
  if (input.action !== 'leave' && input.action !== 'delete') mayTouch(me, chat);
  await rateLimiterService.enforce(`chat:run:${me.id}`, 60, 60);

  switch (input.action) {
    case 'change': {
      const { title, about, photo, place, rules } = input;
      only(title === undefined && about === undefined && photo === undefined && place === undefined ? true : allows(chat, 'change'));
      only(!rules || isAdmin(chat));
      checkPhoto(photo);
      const name = title === undefined ? undefined : checkTitle(title);
      const renamed = name !== undefined && name !== chat.title;
      await prisma.$transaction(async (tx) => {
        await tx.conversation.update({ where: { id: conversationId }, data: { title: name, about: about === undefined ? undefined : about.trim() || null, photo, place, ...(rules && { rules: { ...chat.rules, ...rules } }) } });
        await tx.channel.update({ where: { id: chatId }, data: { updatedAt: new Date(), ...(name && { name }) } });
        if (renamed) await service(tx, chatId, me.id, { what: 'renamed', text: name });
        if (photo && photo !== chat.image) await service(tx, chatId, me.id, { what: 'photo' });
        if (place && place !== chat.place) await service(tx, chatId, me.id, { what: 'place', text: place });
      });
      break;
    }
    case 'add': {
      only(allows(chat, 'add'), 'Only the people who run this group can add somebody.');
      if (await prisma.conversationParticipant.count({ where: { conversationId, ...active } }) >= CHAT_LIMITS.members) throw new ChatError(FULL, 409);
      const known = await prisma.conversationParticipant.findMany({ where: { conversationId, userId: { in: input.people } }, select: { userId: true, leftAt: true, removedAt: true } });
      const inside = new Set(known.filter(({ leftAt }) => !leftAt).map(({ userId }) => userId));
      const invites = await prisma.conversationInvitation.findMany({ where: { conversationId, inviteeId: { in: input.people }, OR: [{ status: 'DECLINED', updatedAt: { gt: new Date(Date.now() - NO_FOR) } }, { status: 'PENDING', expiresAt: { gt: new Date() } }] }, select: { inviteeId: true } });
      // Whoever still has an invitation lying there is not told again.
      const out = new Set([...(isAdmin(chat) ? [] : known.filter(({ removedAt }) => removedAt).map(({ userId }) => userId)), ...invites.map(({ inviteeId }) => inviteeId)]);
      const { ask, tooMany } = await sortOut(me, input.people.filter((id) => !inside.has(id)), out);
      if (tooMany) throw new ChatError(ENOUGH, 429);
      await prisma.$transaction((tx) => invite(tx, me, conversationId, ask));
      await tellInvited(me, chatId, chat.title!, ask);
      break;
    }
    case 'remove': {
      only(isAdmin(chat));
      if (input.userId === me.id) throw new ChatError('To go yourself, leave the group.');
      const role = await member(input.userId);
      only(role !== 'OWNER' && (role !== 'ADMIN' || chat.role === 'OWNER'), 'Only the owner can do that.');
      await prisma.$transaction(async (tx) => {
        await tx.conversationParticipant.update({ where: { conversationId_userId: { conversationId, userId: input.userId } }, data: { leftAt: new Date(), removedAt: new Date(), role: 'MEMBER' } });
        // Whoever they asked in would come in their name.
        await settleInvites(tx, { conversationId, inviterId: input.userId }, 'REVOKED');
        await endOffers(tx, conversationId, input.userId);
        await reshape(tx, chat);
        await service(tx, chatId, me.id, { what: 'removed', whom: [input.userId] });
      });
      break;
    }
    case 'owner': {
      only(chat.role === 'OWNER', 'Only the owner can do that.');
      await member(input.userId);
      if (input.userId === me.id) throw new ChatError('That is you already.');
      // One question at a time; I run it until they say yes.
      await prisma.$transaction(async (tx) => {
        await endOffers(tx, conversationId);
        await tx.conversationInvitation.create({ data: { conversationId, inviterId: me.id, inviteeId: input.userId, status: 'OWNER', expiresAt: new Date(Date.now() + INVITED_FOR) } });
      });
      const { name } = (await peopleById([me.id])).get(me.id)!;
      leaveNote(chatId, [input.userId], { type: 'group_invitation', title: `${name} asks you to run ${chat.title}`, body: 'It’s yours when you say yes.', actorId: me.id });
      break;
    }
    case 'role': {
      // Nobody is asked before they become an admin, so they can also stop by themselves.
      const stop = input.userId === me.id && chat.role === 'ADMIN' && input.role === 'MEMBER';
      only(chat.role === 'OWNER' || stop, 'Only the owner can do that.');
      await member(input.userId);
      if (input.userId === me.id && !stop) throw new ChatError('That is you already.');
      await prisma.$transaction(async (tx) => {
        await tx.conversationParticipant.update({ where: { conversationId_userId: { conversationId, userId: input.userId } }, data: { role: input.role } });
        await reshape(tx, chat);
        await tx.channel.update({ where: { id: chatId }, data: { updatedAt: new Date() } });
      });
      break;
    }
    case 'link':
      only(isAdmin(chat));
      await prisma.conversation.update({ where: { id: conversationId }, data: { inviteCode: randomBytes(9).toString('base64url'), inviteExpiresAt: input.hours === null ? null : new Date(Date.now() + input.hours * 3_600_000), inviteMaxUses: input.maxUses, inviteUses: 0, inviteApproval: input.approval } });
      break;
    case 'end-link':
      only(isAdmin(chat));
      await prisma.conversation.update({ where: { id: conversationId }, data: { inviteCode: null } });
      break;
    case 'answer-join':
      await answerJoin(me, chat, input.userId, input.accept);
      break;
    case 'leave': {
      const others = await prisma.conversationParticipant.findMany({ where: { conversationId, userId: { not: me.id }, ...active }, orderBy: [{ joinedAt: 'asc' }, { userId: 'asc' }], select: { userId: true, role: true } });
      dropLater(await prisma.$transaction(async (tx) => {
        if (!others.length) return end(tx, chat);
        await service(tx, chatId, me.id, { what: 'left' });
        await endOffers(tx, conversationId, me.id);
        if (chat.role === 'OWNER') {
          const { userId } = others.find(({ role }) => role === 'ADMIN') ?? others[0];
          await tx.conversationParticipant.update({ where: { conversationId_userId: { conversationId, userId } }, data: { role: 'OWNER' } });
          await service(tx, chatId, me.id, { what: 'owner', whom: [userId] });
        }
        await tx.conversationParticipant.update({ where: { conversationId_userId: { conversationId, userId: me.id } }, data: { leftAt: new Date(), role: 'MEMBER' } });
        await reshape(tx, chat);
        return [];
      }));
      return { details: null };
    }
    case 'delete':
      only(chat.role === 'OWNER', 'Only the owner can delete the group.');
      dropLater(await prisma.$transaction((tx) => end(tx, chat)));
      return { details: null };
  }
  return { details: await loadDetails(me, await enter(me, chatId)) };
}

const OVER: GroupPreview = { title: '', about: null, image: null, faces: [], members: 0, friends: [], state: 'over', chatId: null };
/** The group behind a link, and how I stand to it. A link that ended says nothing about its group. */
async function behind(db: Tx, me: Me, code: string) {
  const group = await db.conversation.findUnique({
    where: { inviteCode: code },
    include: { channel: { select: { id: true } }, joinRequests: { where: { userId: me.id } }, participants: { where: active, orderBy: { joinedAt: 'asc' }, select: { userId: true, role: true, user: { select: personSelect } } } },
  });
  if (!group?.channel) return null;
  const owner = group.participants.find(({ role }) => role === 'OWNER')?.userId;
  const state: GroupPreview['state'] = group.participants.some(({ userId }) => userId === me.id) ? 'member'
    : (group.inviteExpiresAt && group.inviteExpiresAt < new Date()) || (group.inviteMaxUses !== null && group.inviteUses >= group.inviteMaxUses)
      || (await db.conversationParticipant.count({ where: { conversationId: group.id, userId: me.id, removedAt: { not: null } } })) > 0
      || (owner && (await db.userBlock.count({ where: { OR: [{ blockerId: owner, blockedId: me.id }, { blockerId: me.id, blockedId: owner }] } }))) ? 'over'
      : group.participants.length >= CHAT_LIMITS.members ? 'full' : group.joinRequests.length ? 'asked' : group.inviteApproval ? 'approval' : 'open';
  return { group, channelId: group.channel.id, state };
}
export async function preview(me: Me, code: string): Promise<GroupPreview> {
  const found = await behind(prisma, me, code);
  if (!found || found.state === 'over') return OVER;
  const { group, channelId, state } = found;
  const people = group.participants.map(({ user }) => user);
  const ties = await tiesWith(me.id, people.map(({ id }) => id));
  return {
    title: group.title ?? 'Group', about: group.about, image: group.photo, members: people.length, state, chatId: state === 'member' ? channelId : null,
    faces: people.slice(0, 4).map(toPerson), friends: people.filter(({ id }) => ties.get(id)!.friend).slice(0, 8).map(toPerson),
  };
}
export async function join(me: Me, code: string): Promise<{ state: GroupPreview['state']; chat: ChatRow | null }> {
  await rateLimiterService.enforce(`chat:join:${me.id}`, 20, 60);
  const first = await behind(prisma, me, code);
  if (!first) return { state: 'over', chat: null };
  const state = await prisma.$transaction(async (tx): Promise<GroupPreview['state']> => {
    // Looked at again with the chat's row held: the last use of a link is given out once.
    await tx.$queryRaw`SELECT id FROM channels WHERE id = ${first.channelId} FOR UPDATE`;
    const now = await behind(tx, me, code);
    if (!now) return 'over';
    const chat = { id: now.channelId, conversationId: now.group.id };
    if (now.state === 'approval') {
      await tx.conversationJoinRequest.createMany({ data: { conversationId: chat.conversationId, userId: me.id }, skipDuplicates: true });
      await reshape(tx, chat);
      return 'asked';
    }
    if (now.state !== 'open') return now.state;
    await letIn(tx, chat, [me.id]);
    await tx.conversation.update({ where: { id: chat.conversationId }, data: { inviteUses: { increment: 1 } } });
    await service(tx, chat.id, me.id, { what: 'joined-by-link' });
    return 'member';
  });
  return { state, chat: state === 'member' ? await toRow(me, await enter(me, first.channelId)) : null };
}
