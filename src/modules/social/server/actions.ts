import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { turnedAway } from '@/src/server/infrastructure/db/postgres/repositories/cohortDoor.repo';
import { PLEDGE_TIMES, type SocialAction } from '@/src/modules/social/shared/contracts';
import { CLAIMS } from '@/src/modules/social/shared/claims';
import { COMPANY, LEAVABLE, readLook, type Company, type Look } from '@/src/modules/social/shared/look';
import { EXCUSES, LEFT_LINES, cheerLine } from '@/src/modules/social/shared/nudges';
import { GOALS, dayIn, isDone, winBack, winBackPrice } from '@/src/modules/social/shared/rules';
import { finishedPieces, piecesIn, recordLearning } from './activity';
import { OPENS_MS, changeBetween, pledgeTitle, postBetween, promiseCard, refreshPromise } from './cards';
import { markRestored, openDay } from './days';
import { accept, befriendByLink, decline, follow, part } from './follows';
import { readNotes, seedOf } from './load';
import { CHEER_DAYS, FEED_KINDS, isBig } from './feed';
import { setPartner, setWord } from './partners';
import { wearsFor } from './wears';
import { SocialError, bookXp, called, firstName, friendOf, lockProfile, personSelect, settled, tell } from './people';
import { mergeUserPreferences } from '@/src/shared/preferences/contracts';
import { loadToday } from './today';

const MAX_PLEDGES = 5;
/** Asking one friend, taking it back and asking again is a doorbell. */
const MAX_ASKED = 3;
const OPEN = { in: ['PROPOSED', 'ACTIVE'] };
type Of<A extends SocialAction['action']> = Extract<SocialAction, { action: A }>;

const nameOf = async (userId: string) => firstName(await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: personSelect }));

/** Runs one action. Returns what to say to the person who did it, a cohort they should now be in, and what was inside. */
export async function act(userId: string, input: SocialAction): Promise<{ message?: string; join?: string; inside?: { item: Company | null; text: string | null } }> {
  switch (input.action) {
    case 'befriend': return befriend(userId, input);
    case 'answer': return answer(userId, input);
    case 'unfriend':
      await part(userId, input.userId);
      return {};
    case 'nudge': return nudge(userId, input);
    case 'cheer': return cheer(userId, input.userId);
    case 'invite': return invite(userId, input);
    case 'pledge': return pledge(userId, input);
    case 'answer-pledge': return answerPledge(userId, input);
    case 'rescue': return rescue(userId, input.userId);
    case 'goal': return setGoal(userId, input.goal);
    case 'look': return setLook(userId, input.look);
    case 'partner': return setPartner(userId, input.userId, input.on);
    case 'word': return setWord(userId, input.userId, input.word);
    case 'leave': return leave(userId, input);
    case 'open': return open(userId, input.parcelId);
    case 'tease': return tease(userId, input);
    case 'guess': return guess(userId, input);
    case 'excuse': return excuse(userId, input);
    case 'read':
      await readNotes(userId, { in: input.ids });
      return {};
  }
}

/** A question, by name and by link, unless they let anyone follow. */
async function befriend(userId: string, { username, userId: otherId, code }: Of<'befriend'>) {
  const named = code ? null : otherId ?? (await prisma.user.findFirst({ where: called(username ?? ''), select: { id: true } }))?.id;
  if (!code && !named) throw new SocialError('We couldn’t find them.', 404);
  const { was, now, other } = code ? await befriendByLink(userId, code) : await follow(userId, named!);
  const name = firstName(other);
  if (now.tie === 'friends') return { message: was.tie === 'friends' ? `You and ${name} are already friends.` : `You and ${name} are friends now.` };
  if (now.tie === 'following') return { message: was.tie === 'following' ? `You follow ${name} already. You’re friends once they follow you too.` : `You follow ${name} now.` };
  return { message: was.tie === 'asked' ? `${name} hasn’t answered yet.` : `We asked ${name}.` };
}

/** A request goes by the id of whoever asked. Yes means both follow each other. */
async function answer(userId: string, { friendshipId: askerId, accept: yes }: Of<'answer'>) {
  if (!yes) {
    await decline(userId, askerId);
    return {};
  }
  await accept(userId, askerId, true);
  return { message: 'You’re friends now.' };
}

async function friendToday(userId: string, friendId: string) {
  const { people, friends } = await loadToday(userId);
  const partner = friendId !== userId && people.find(({ id }) => id === friendId);
  if (partner) return { ...partner, partner: true };
  const { id } = await friendOf(userId, friendId);
  const friend = friends.find((one) => one.id === id);
  if (!friend || friend.private) throw new SocialError(`${await nameOf(id)} keeps their days to themselves.`, 403);
  return { ...friend, partner: false, streak: 0 };
}

async function nudge(userId: string, { userId: friendId, line }: Of<'nudge'>) {
  // The page's own rules decide what may be said, so nobody can send words of their own.
  const friend = await friendToday(userId, friendId);
  if (friend.in) throw new SocialError(`${friend.name} is already done for today.`, 409);
  // Nudges are for partners. Any friend may say hello to somebody who has been away for days, once a week.
  if (!friend.lines.length) throw friend.partner || friend.nudged ? new SocialError(`You already nudged ${friend.name}.`, 409) : new SocialError(`Only partners nudge each other. Ask ${friend.name} first.`, 403);
  const text = friend.lines.includes(line) ? line : friend.lines[0];
  const loud = await rings(friendId);
  const ref = await prisma.$transaction(async (tx) => {
    const { timezone } = await lockProfile(tx, friendId);
    const [sent] = await tx.nudge.createManyAndReturn({ data: [{ fromId: userId, toId: friendId, day: dayIn(timezone), text }], skipDuplicates: true, select: { id: true } });
    if (!sent) throw new SocialError(`You already nudged ${friend.name} today.`, 409);
    return postBetween(tx, userId, friendId, text, { card: 'nudge', id: sent.id, line: text, answer: null, came: false });
  });
  // Quiet ones lie in the chat; whoever sent it is not told.
  if (loud) await tell(friendId, { type: 'nudge', actorId: userId, title: `${await nameOf(userId)} ${friend.partner ? 'nudged you' : 'is thinking of you'}`, body: text, ref });
  return { message: `Sent to ${friend.name}.` };
}

/** Whether another nudge may ring: always, once a day, or never. */
async function rings(userId: string) {
  const { nudgeFrequency } = mergeUserPreferences(await prisma.userPreference.findUnique({ where: { userId } })).social;
  if (nudgeFrequency !== 'gentle') return nudgeFrequency !== 'off';
  return !(await prisma.notification.count({ where: { userId, type: 'nudge', createdAt: { gt: new Date(Date.now() - 20 * 3_600_000) } } }));
}

async function cheer(userId: string, friendId: string) {
  const friend = await friendToday(userId, friendId);
  // For today, or for something the feed tells of.
  if (!friend.in && !(await prisma.socialEvent.count({ where: { userId: friendId, kind: { in: FEED_KINDS }, createdAt: { gt: new Date(Date.now() - CHEER_DAYS * 86_400_000) } } }))
    && !(await prisma.badge.count({ where: { userId: friendId, earnedAt: { gt: new Date(Date.now() - CHEER_DAYS * 86_400_000) } } }))) throw new SocialError(`${friend.name} isn’t done for today yet.`, 409);
  const lately = await prisma.socialEvent.findMany({ where: { userId: friendId, kind: { in: FEED_KINDS }, createdAt: { gt: new Date(Date.now() - CHEER_DAYS * 86_400_000) } }, orderBy: { createdAt: 'desc' } });
  const big = lately.find(({ kind, data }) => isBig(kind, data));
  const sent = await prisma.$transaction(async (tx) => {
    const { timezone } = await lockProfile(tx, friendId);
    const day = dayIn(timezone);
    const line = cheerLine(friend.streak, seedOf(userId, friendId, day), big && { kind: big.kind, data: big.data });
    const where = { kind: 'CHEER', fromId: userId, toId: friendId, day };
    const [row] = await tx.nudge.createManyAndReturn({ data: [{ ...where, text: line }], skipDuplicates: true, select: { id: true } });
    if (row) {
      await bookXp(tx, friendId, 'got', day);
      return { line, ref: await postBetween(tx, userId, friendId, line, { card: 'cheer', id: row.id, line }) };
    }
    // One a day. But a high five from the morning is not one for what they pulled off in the evening, so then it counts anew.
    const { count } = big ? await tx.nudge.updateMany({ where: { ...where, createdAt: { lt: big.createdAt } }, data: { text: line, createdAt: new Date() } }) : { count: 0 };
    return count ? { line, ref: await postBetween(tx, userId, friendId, line, { card: 'cheer', id: `${friendId}:${big!.id}`, line }) } : null;
  });
  if (sent) await prisma.$transaction(async (tx) => { const { timezone } = await lockProfile(tx, userId); await bookXp(tx, userId, 'gave', dayIn(timezone)); });
  if (sent) await tell(friendId, { type: 'cheer', actorId: userId, title: `${await nameOf(userId)} is cheering for you`, body: sent.line, ref: sent.ref });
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
  if (await prisma.pledge.count({ where: { createdBy: userId, createdAt: { gt: new Date(Date.now() - 86_400_000) }, members: { some: { userId: friendId } } } }) >= MAX_ASKED) throw new SocialError(`That’s enough for ${firstName(friend)} today. Ask again tomorrow.`, 429);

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
  const words = pledgeTitle({ kind, ...rest }, title);
  const ref = await prisma.$transaction(async (tx) => {
    const { id } = await tx.pledge.create({ data: { ...rest, kind, cohortId, createdBy: userId, members: { create: [{ userId, target }, { userId: friendId, target }] } } });
    return postBetween(tx, userId, friendId, words, await promiseCard(tx, id));
  });
  await tell(friendId, { type: 'pledge', actorId: userId, title: `${await nameOf(userId)} wants to do this with you`, body: words, ref });
  return { message: `We asked ${firstName(friend)}. It starts when they say yes.` };
}

async function answerPledge(userId: string, { pledgeId, accept }: Of<'answer-pledge'>) {
  const row = await prisma.pledge.findFirst({ where: { id: pledgeId, status: 'PROPOSED', members: { some: { userId } } }, include: { members: true, cohort: { select: { visibility: true, isPublished: true, title: true } } } });
  if (!row) throw new SocialError('That goal is gone.', 404);
  await settled(userId, row.createdBy, 'pledge');
  if (!accept) {
    await prisma.pledge.updateMany({ where: { id: pledgeId, status: 'PROPOSED' }, data: { status: 'ENDED' } });
    await refreshPromise(pledgeId);
    return {};
  }
  if (row.createdBy === userId) throw new SocialError('They have to answer this one.', 403);
  await friendOf(userId, row.createdBy);

  if (row.cohortId && await turnedAway(prisma, row.cohortId, userId)) throw new SocialError('That cohort is not open to you.', 403);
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
  await tell(row.createdBy, { type: 'pledge_accepted', actorId: userId, title: `${await nameOf(userId)} is in`, body: `${pledgeTitle(row, row.cohort?.title ?? null)}. It starts now.`, ref: await refreshPromise(pledgeId) });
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

/** My creature. */
async function setLook(userId: string, look: Look) {
  await prisma.$transaction(async (tx) => {
    const { xp, look: before } = await lockProfile(tx, userId);
    const next = readLook(look, userId);
    if (next.wear && next.wear !== readLook(before, userId).wear && !(await wearsFor(tx, userId, xp)).includes(next.wear)) throw new SocialError('That isn’t yours yet.', 403);
    await tx.socialProfile.update({ where: { userId }, data: { look: { ...next } } });
  });
  return {};
}

/** Something for a friend that opens once their day is done. Only for whoever has done their own. */
async function leave(userId: string, { userId: friendId, item, text }: Of<'leave'>) {
  const friend = await friendOf(userId, friendId);
  const self = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { ...personSelect, email: true } });
  if (item && !(LEAVABLE as readonly Company[]).includes(item)) throw new SocialError('That one can’t be given away.');
  // Anybody can be on the guest account, so it only says what we wrote.
  if (!(LEFT_LINES as readonly string[]).includes(text)) {
    if (isSharedGuestAccount(self)) throw new SocialError('Pick one of the lines, or sign in to write your own.', 403);
    // The same people who can’t write in a chat.
    if (await prisma.userRestriction.count({ where: { userId, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } })) throw new SocialError('You can’t write at the moment. Pick one of our lines.', 403);
  }
  const { day } = await prisma.$transaction((tx) => openDay(tx, userId));
  if (!day.done) throw new SocialError('Do your own day first. Then you can leave something.', 409);
  const { ref, ready } = await prisma.$transaction(async (tx) => {
    const key = dayIn((await lockProfile(tx, friendId)).timezone);
    const ready = !!(await tx.activityDay.findUnique({ where: { userId_day: { userId: friendId, day: key } }, select: { done: true } }))?.done;
    const [left] = await tx.parcel.createManyAndReturn({ data: [{ kind: 'LEFT', fromId: userId, toId: friendId, key, item, text }], skipDuplicates: true, select: { id: true } });
    if (!left) throw new SocialError(`You already left something for ${firstName(friend)} today.`, 409);
    // What it is stays with us until it opens.
    return { ready, ref: await postBetween(tx, userId, friendId, 'A present', { card: 'present', id: left.id, ready, opened: false, item: null, text: null }) };
  });
  await tell(friendId, { type: 'left', actorId: userId, title: `${firstName(self)} left you something`, body: ready ? 'You can open it right away.' : 'It opens when your day is done.', ref });
  return { message: `It’s waiting for ${firstName(friend)}.` };
}

async function open(userId: string, parcelId: string) {
  const parcel = await prisma.parcel.findFirst({ where: { id: parcelId, toId: userId, kind: 'LEFT' } });
  if (!parcel) throw new SocialError('That’s gone.', 404);
  const inside = { item: COMPANY.find((item) => item === parcel.item) ?? null, text: parcel.text };
  if (parcel.openedAt) return { inside };
  const { day } = await prisma.$transaction((tx) => openDay(tx, userId));
  if (!day.done && Date.now() - parcel.createdAt.getTime() < OPENS_MS) throw new SocialError('It opens when your day is done.', 409);
  const { count } = await prisma.parcel.updateMany({ where: { id: parcelId, openedAt: null }, data: { openedAt: new Date() } });
  await settled(userId, parcel.fromId, 'left');
  const ref = await changeBetween(parcel.fromId, userId, { card: 'present', id: parcel.id, ready: true, opened: true, ...inside });
  if (count) await tell(parcel.fromId, { type: 'left_opened', actorId: userId, title: `${await nameOf(userId)} opened what you left`, body: parcel.text ?? '', ref });
  return { inside };
}

/** One of our claims, for a friend to see through. */
async function tease(userId: string, { userId: friendId, claim }: Of<'tease'>) {
  const friend = await friendOf(userId, friendId);
  if (!CLAIMS[claim]) throw new SocialError('Pick another one.');
  const { text } = CLAIMS[claim];
  const ref = await prisma.$transaction(async (tx) => {
    const { timezone } = await lockProfile(tx, friendId);
    const [sent] = await tx.parcel.createManyAndReturn({ data: [{ kind: 'CLAIM', fromId: userId, toId: friendId, key: dayIn(timezone), item: String(claim) }], skipDuplicates: true, select: { id: true } });
    if (!sent) throw new SocialError(`${firstName(friend)} already has one from you today.`, 409);
    return postBetween(tx, userId, friendId, text, { card: 'claim', id: sent.id, text, result: null });
  });
  await tell(friendId, { type: 'claim', actorId: userId, title: `${await nameOf(userId)} says`, body: `${text} True or nonsense?`, ref });
  return { message: `Let’s see if ${firstName(friend)} falls for it.` };
}

async function guess(userId: string, { parcelId, truth }: Of<'guess'>) {
  const parcel = await prisma.parcel.findFirst({ where: { id: parcelId, toId: userId, kind: 'CLAIM' } });
  const claim = CLAIMS[Number(parcel?.item)];
  if (!parcel || !claim) throw new SocialError('That’s gone.', 404);
  const right = claim.truth === truth;
  // The first guess counts.
  const { count } = await prisma.parcel.updateMany({ where: { id: parcelId, openedAt: null }, data: { openedAt: new Date(), right } });
  await settled(userId, parcel.fromId, 'claim');
  if (!count) return {};
  const ref = await changeBetween(parcel.fromId, userId, { card: 'claim', id: parcel.id, result: { right, truth: claim.truth, why: claim.why } });
  await tell(parcel.fromId, { type: 'claim_answer', actorId: userId, title: right ? `${await nameOf(userId)} saw through you` : `You got ${await nameOf(userId)}`, body: claim.text, ref });
  return {};
}

/** Instead of coming. Always accepted. */
async function excuse(userId: string, { userId: friendId, excuse: index }: Of<'excuse'>) {
  await friendOf(userId, friendId);
  const said = EXCUSES[index];
  if (!said) throw new SocialError('Pick one of these.');
  const nudged = await prisma.nudge.findFirst({ where: { fromId: friendId, toId: userId, kind: 'NUDGE', excuse: null, createdAt: { gt: new Date(Date.now() - 2 * 86_400_000) } }, orderBy: { createdAt: 'desc' } });
  await settled(userId, friendId, 'nudge');
  if (nudged) {
    await prisma.nudge.update({ where: { id: nudged.id }, data: { excuse: said } });
    const ref = await changeBetween(friendId, userId, { card: 'nudge', id: nudged.id, answer: said });
    await tell(friendId, { type: 'excuse', actorId: userId, title: `${await nameOf(userId)} sent an excuse`, body: said, ref });
  }
  return { message: 'Excuse accepted. See you tomorrow.' };
}

/** My friends, and which of them are in a cohort already. */
export async function friendsAround(userId: string, cohortId: string) {
  const links = await prisma.friendship.findMany({ where: { acceptedAt: { not: null }, OR: [{ lowId: userId }, { highId: userId }] }, select: { lowId: true, highId: true } });
  const ids = links.map((link) => (link.lowId === userId ? link.highId : link.lowId));
  if (!ids.length) return [];
  const people = await prisma.user.findMany({ where: { id: { in: ids } }, select: { ...personSelect, cohortMemberships: { where: { cohortId }, select: { userId: true } } } });
  return people.map((user) => ({ id: user.id, name: firstName(user), image: user.image, member: user.cohortMemberships.length > 0 }));
}
