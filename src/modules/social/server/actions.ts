import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { PLEDGE_TIMES, type SocialAction } from '@/src/modules/social/shared/contracts';
import { cheerLine } from '@/src/modules/social/shared/nudges';
import { GOALS, dayIn, isDone, winBack, winBackPrice } from '@/src/modules/social/shared/rules';
import { finishedPieces, markRestored, openDay, recordLearning } from './activity';
import { loadBodyDoubling, pledgeTitle, seedOf } from './load';
import { SocialError, blockedWith, firstName, friendOf, lockProfile, pair, personSelect, piecesIn, tell } from './people';

const MAX_WAITING = 30;
const MAX_FRIENDS = 60;
const MAX_PLEDGES = 5;
const OPEN = { in: ['PROPOSED', 'ACTIVE'] };
type Of<A extends SocialAction['action']> = Extract<SocialAction, { action: A }>;

const nameOf = async (userId: string) => firstName(await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: personSelect }));

/** Runs one action. Returns what to say to the person who did it, and a cohort they should now be in. */
export async function act(userId: string, input: SocialAction): Promise<{ message?: string; join?: string }> {
  switch (input.action) {
    case 'befriend': return befriend(userId, input);
    case 'answer': return answer(userId, input);
    case 'unfriend': return unfriend(userId, input.userId);
    case 'nudge': return nudge(userId, input);
    case 'cheer': return cheer(userId, input.userId);
    case 'invite': return invite(userId, input);
    case 'pledge': return pledge(userId, input);
    case 'answer-pledge': return answerPledge(userId, input);
    case 'rescue': return rescue(userId, input.userId);
    case 'goal': return setGoal(userId, input.goal);
    case 'read':
      await prisma.notification.updateMany({ where: { userId, scopeType: 'social', isRead: false }, data: { isRead: true, readAt: new Date() } });
      return {};
  }
}

/** The card on the page was answered, so its note has nothing left to say. */
const settled = (userId: string, actorId: string, type: 'friend_request' | 'pledge') =>
  prisma.notification.updateMany({ where: { userId, actorId, type, isRead: false }, data: { isRead: true, readAt: new Date() } });

/** By name it is a question; whoever has somebody's link was already invited. */
async function befriend(userId: string, { username, userId: otherId, code }: Of<'befriend'>) {
  const other = code
    ? (await prisma.socialProfile.findUnique({ where: { friendCode: code }, select: { user: { select: personSelect } } }))?.user
    : await prisma.user.findFirst({ where: otherId ? { id: otherId } : { username: { equals: username?.replace(/^@+/, ''), mode: 'insensitive' } }, select: personSelect });
  if (!other || (await blockedWith(userId)).has(other.id)) throw new SocialError('We couldn’t find them.', 404);
  if (other.id === userId) throw new SocialError('That’s you.');

  const name = firstName(other);
  const existing = await prisma.friendship.findUnique({ where: { lowId_highId: pair(userId, other.id) } });
  if (existing?.acceptedAt) return { message: `You and ${name} are already friends.` };
  if (await prisma.friendship.count({ where: { acceptedAt: { not: null }, OR: [{ lowId: userId }, { highId: userId }] } }) >= MAX_FRIENDS) throw new SocialError('You have as many friends here as fit. Remove somebody first.');

  const self = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: personSelect });
  const me = firstName(self);
  // A link is a yes in advance to whoever was sent it, but not to every visitor on the shared guest account.
  if ((code && !isSharedGuestAccount(self)) || (existing && existing.requesterId !== userId)) {
    await prisma.friendship.upsert({
      where: { lowId_highId: pair(userId, other.id) }, create: { ...pair(userId, other.id), requesterId: userId, acceptedAt: new Date() }, update: { acceptedAt: new Date() },
    });
    await settled(userId, other.id, 'friend_request');
    await tell(other.id, { type: 'friend', actorId: userId, title: `${me} is your friend now`, body: 'You’ll see when they’re learning.' });
    return { message: `You and ${name} are friends now.` };
  }
  if (existing) return { message: `${name} hasn’t answered yet.` };
  if (await prisma.friendship.count({ where: { requesterId: userId, acceptedAt: null } }) >= MAX_WAITING) throw new SocialError('Too many people still have to answer. Give them a moment.');
  await prisma.friendship.createMany({ data: [{ ...pair(userId, other.id), requesterId: userId }], skipDuplicates: true });
  await tell(other.id, { type: 'friend_request', actorId: userId, title: `${me} wants to be friends`, body: 'You’d see when the other one is learning.' });
  return { message: `We asked ${name}.` };
}

async function answer(userId: string, { friendshipId, accept }: Of<'answer'>) {
  const row = await prisma.friendship.findFirst({ where: { id: friendshipId, acceptedAt: null, OR: [{ lowId: userId }, { highId: userId }] } });
  if (!row) throw new SocialError('That request is gone.', 404);
  await settled(userId, row.requesterId, 'friend_request');
  if (!accept) {
    await prisma.friendship.deleteMany({ where: { id: row.id, acceptedAt: null } });
    return {};
  }
  if (row.requesterId === userId) throw new SocialError('They have to answer this one.', 403);
  await prisma.friendship.update({ where: { id: row.id }, data: { acceptedAt: new Date() } });
  await tell(row.requesterId, { type: 'friend', actorId: userId, title: `${await nameOf(userId)} said yes`, body: 'You’ll see when they’re learning.' });
  return { message: 'You’re friends now.' };
}

async function unfriend(userId: string, friendId: string) {
  await prisma.$transaction([
    prisma.friendship.deleteMany({ where: pair(userId, friendId) }),
    prisma.pledge.updateMany({ where: { status: OPEN, AND: [{ members: { some: { userId } } }, { members: { some: { userId: friendId } } }] }, data: { status: 'ENDED' } }),
  ]);
  return {};
}

async function nudge(userId: string, { userId: friendId, line }: Of<'nudge'>) {
  // The page's own rules decide what may be said, so nobody can send words of their own.
  const friend = (await loadBodyDoubling(userId)).friends.find(({ id }) => id === friendId);
  if (!friend) throw new SocialError('You two are not friends yet.', 403);
  if (friend.done) throw new SocialError(`${friend.name} is already done for today.`, 409);
  if (!friend.lines.length) throw new SocialError(`You already nudged ${friend.name} today.`, 409);
  const text = friend.lines.includes(line) ? line : friend.lines[0];
  const profile = await prisma.$transaction((tx) => lockProfile(tx, friendId));
  const { count } = await prisma.nudge.createMany({ data: [{ fromId: userId, toId: friendId, day: dayIn(profile.timezone), text }], skipDuplicates: true });
  if (!count) throw new SocialError(`You already nudged ${friend.name} today.`, 409);
  await tell(friendId, { type: 'nudge', actorId: userId, title: `${await nameOf(userId)} nudged you`, body: text });
  return { message: `Sent to ${friend.name}.` };
}

/** For today, or for what they pulled off lately. */
async function cheer(userId: string, friendId: string) {
  const page = await loadBodyDoubling(userId);
  const friend = page.friends.find(({ id }) => id === friendId);
  if (!friend) throw new SocialError('You two are not friends yet.', 403);
  if (!friend.done && !page.feats.some(({ person }) => person.id === friendId)) throw new SocialError(`${friend.name} isn’t done for today yet.`, 409);
  const profile = await prisma.$transaction((tx) => lockProfile(tx, friendId));
  const day = dayIn(profile.timezone);
  const text = cheerLine(friend.streak, seedOf(userId, friendId, day));
  const { count } = await prisma.nudge.createMany({ data: [{ kind: 'CHEER', fromId: userId, toId: friendId, day, text }], skipDuplicates: true });
  if (count) await tell(friendId, { type: 'cheer', actorId: userId, title: `${await nameOf(userId)} is cheering for you`, body: text });
  return { message: `${friend.name} will see it.` };
}

/** Anybody can point a friend at a public cohort; only who runs an invite-only one can hand out its link. */
async function invite(userId: string, { userId: friendId, cohortId }: Of<'invite'>) {
  const friend = await friendOf(userId, friendId);
  const cohort = await prisma.cohort.findFirst({
    where: { id: cohortId, isPublished: true }, select: {
      title: true, visibility: true, inviteCode: true, creatorId: true,
      members: { where: { userId: { in: [userId, friendId] } }, select: { userId: true, role: true } },
    },
  });
  const mine = cohort?.members.find((member) => member.userId === userId);
  const runs = cohort?.creatorId === userId || mine?.role === 'CREATOR' || mine?.role === 'MODERATOR';
  const href = cohort?.visibility === 'PUBLIC' ? `/cohort/${cohortId}/overview` : cohort?.inviteCode && runs ? `/invite/${cohort.inviteCode}` : null;
  if (!cohort || !href) throw new SocialError('You can’t invite people to this one.', 403);
  if (cohort.members.some((member) => member.userId === friendId)) return { message: `${firstName(friend)} is already in.` };
  const asked = await prisma.notification.count({ where: { userId: friendId, actorId: userId, type: 'cohort_invite', entityId: href, createdAt: { gt: new Date(Date.now() - 86_400_000) } } });
  if (!asked) await tell(friendId, { type: 'cohort_invite', actorId: userId, title: `${await nameOf(userId)} saved you a seat`, body: cohort.title, ref: href });
  return { message: `We told ${firstName(friend)}.` };
}

async function pledge(userId: string, { userId: friendId, time, cohortId }: Of<'pledge'>) {
  const friend = await friendOf(userId, friendId);
  const open = await prisma.pledge.findMany({ where: { status: OPEN, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }], members: { some: { userId } } }, include: { members: true } });
  const kind = cohortId ? 'COHORT' : 'TIME';
  if (open.some((row) => row.kind === kind && (row.cohortId ?? undefined) === cohortId && row.members.some((member) => member.userId === friendId))) {
    throw new SocialError(`You and ${firstName(friend)} already have one like this open.`, 409);
  }
  if (open.length >= MAX_PLEDGES) throw new SocialError('Five shared goals is plenty. Finish one first.', 409);

  let terms: { minutes: number | null; days: number; target: number };
  let title: string | null = null;
  if (cohortId) {
    const cohort = await prisma.cohort.findFirst({
      where: { id: cohortId, isPublished: true, members: { some: { userId } }, OR: [{ visibility: 'PUBLIC' }, { AND: [{ members: { some: { userId: friendId } } }] }] }, select: { title: true },
    });
    const target = cohort ? await piecesIn(cohortId) : 0;
    if (!cohort || !target) throw new SocialError('You two can’t do that one together.', 403);
    title = cohort.title;
    // Three pieces a day each, and a little air.
    terms = { minutes: null, days: Math.min(60, Math.max(7, Math.ceil(target / 3) + 2)), target };
  } else {
    const choice = PLEDGE_TIMES[time ?? -1];
    if (!choice) throw new SocialError('Pick one of the goals.');
    terms = { minutes: choice.minutes, days: choice.days, target: choice.target };
  }
  const { target, ...rest } = terms;
  await prisma.pledge.create({ data: { ...rest, kind, cohortId, createdBy: userId, members: { create: [{ userId, target }, { userId: friendId, target }] } } });
  await tell(friendId, { type: 'pledge', actorId: userId, title: `${await nameOf(userId)} wants to do this with you`, body: pledgeTitle({ kind, ...rest }, title) });
  return { message: `We asked ${firstName(friend)}. It starts when they say yes.` };
}

async function answerPledge(userId: string, { pledgeId, accept }: Of<'answer-pledge'>) {
  const row = await prisma.pledge.findFirst({ where: { id: pledgeId, status: 'PROPOSED', members: { some: { userId } } }, include: { members: true, cohort: { select: { visibility: true, isPublished: true, title: true } } } });
  if (!row) throw new SocialError('That goal is gone.', 404);
  await settled(userId, row.createdBy, 'pledge');
  if (!accept) {
    await prisma.pledge.updateMany({ where: { id: pledgeId, status: 'PROPOSED' }, data: { status: 'ENDED' } });
    return {};
  }
  if (row.createdBy === userId) throw new SocialError('They have to answer this one.', 403);
  await friendOf(userId, row.createdBy);

  let join: string | undefined;
  if (row.cohortId) {
    const member = await prisma.cohortMember.findUnique({ where: { cohortId_userId: { cohortId: row.cohortId, userId } }, select: { userId: true } });
    if (!member && !(row.cohort?.isPublished && row.cohort.visibility === 'PUBLIC')) throw new SocialError('That cohort is not open to you.', 403);
    if (!member) join = row.cohortId;
  }
  const done = new Map(await Promise.all(row.members.map(async (member) =>
    [member.userId, row.cohortId ? Math.min(member.target, await finishedPieces(member.userId, row.cohortId)) : 0] as const)));
  if (row.cohortId && row.members.every((member) => done.get(member.userId)! >= member.target)) throw new SocialError('You have both finished that one already.', 409);

  await prisma.$transaction(async (tx) => {
    const { count } = await tx.pledge.updateMany({ where: { id: pledgeId, status: 'PROPOSED' }, data: { status: 'ACTIVE', endsAt: new Date(Date.now() + row.days * 86_400_000) } });
    if (!count) throw new SocialError('That goal is gone.', 404);
    for (const member of row.members) {
      const start = done.get(member.userId)!;
      await tx.pledgeMember.update({
        where: { pledgeId_userId: { pledgeId, userId: member.userId } }, data: { done: start, ...(start >= member.target && { completedAt: new Date() }) },
      });
    }
  });
  await tell(row.createdBy, { type: 'pledge_accepted', actorId: userId, title: `${await nameOf(userId)} is in`, body: `${pledgeTitle(row, row.cohort?.title ?? null)}. It starts now.` });
  return { message: 'You’re both in. It starts now.', join };
}

/** Brings back a streak that just broke, my own or a friend's. Saved days pay first, then my gems. */
async function rescue(userId: string, friendId = userId) {
  const mine = friendId === userId;
  const friend = mine ? null : await friendOf(userId, friendId);
  const streak = await prisma.$transaction(async (tx) => {
    // Always the same order, so two friends saving each other at once cannot block each other.
    for (const id of [...new Set([userId, friendId])].sort()) await lockProfile(tx, id);
    const { profile, today } = await openDay(tx, friendId);
    if (profile.lostOn !== today) throw new SocialError('That streak is not waiting any more.', 409);
    const price = winBackPrice(profile);
    if (price) {
      const { count } = await tx.socialProfile.updateMany({ where: { userId, gems: { gte: price } }, data: { gems: { decrement: price } } });
      if (!count) throw new SocialError(mine ? 'A few more pieces today bring it back.' : 'You can’t save this one yet.', 409);
      await tx.gemEntry.create({ data: { userId, amount: -price, reason: 'rescue', ref: `${friendId}:${today}` } });
    }
    const { keep, restoredDays } = winBack(profile, today);
    await markRestored(tx, friendId, restoredDays, profile.goal);
    const { streak: days, longestStreak, lastDoneDay, lostStreak, lostDays, lostOn } = keep;
    await tx.socialProfile.update({
      where: { userId: friendId }, data: { streak: days, longestStreak, lastDoneDay, lostStreak, lostDays, lostOn, restores: Math.max(0, profile.restores - profile.lostDays) },
    });
    return days;
  });
  if (!friend) return { message: `${streak} days, right where you left them.` };
  await tell(friendId, { type: 'rescue', actorId: userId, title: `${await nameOf(userId)} saved your streak`, body: `All ${streak} days are back. Today is yours to do.` });
  return { message: `${firstName(friend)}’s ${streak} days are back.` };
}

async function setGoal(userId: string, goal: number) {
  if (!(GOALS as readonly number[]).includes(goal)) throw new SocialError('Pick one of the three.');
  const finishes = await prisma.$transaction(async (tx) => {
    const { today, day } = await openDay(tx, userId);
    await tx.socialProfile.update({ where: { userId }, data: { goal } });
    if (day.done) return false;
    await tx.activityDay.updateMany({ where: { userId, day: today }, data: { goal } });
    return isDone({ ...day, goal });
  });
  // A smaller goal can already be done.
  if (finishes) await recordLearning({ userId, pieces: 0, seconds: 0 });
  return {};
}

/** My friends, and which of them are in a cohort already. */
export async function friendsAround(userId: string, cohortId: string) {
  const links = await prisma.friendship.findMany({ where: { acceptedAt: { not: null }, OR: [{ lowId: userId }, { highId: userId }] }, select: { lowId: true, highId: true } });
  const ids = links.map((link) => (link.lowId === userId ? link.highId : link.lowId));
  if (!ids.length) return [];
  const people = await prisma.user.findMany({ where: { id: { in: ids } }, select: { ...personSelect, cohortMemberships: { where: { cohortId }, select: { userId: true } } } });
  return people.map((user) => ({ id: user.id, name: firstName(user), image: user.image, member: user.cohortMemberships.length > 0 }));
}
