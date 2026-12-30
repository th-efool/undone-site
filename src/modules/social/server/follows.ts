import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { directKey } from '@/src/server/infrastructure/db/postgres/repositories/chatCards.repo';
import { rateLimiterService } from '@/src/modules/messaging/shared/rateLimits';
import { SOCIAL_PATH } from '@/src/modules/messaging/shared/chat';
import type { PeopleAction, Tie } from '@/src/modules/social/shared/people';
import { checkBadgesLater } from './badges';
import { refreshPromise } from './cards';
import { SocialError, firstName, lockProfile, pair, personSelect, settled, tell, type Row, type Tx } from './people';

const MAX_FRIENDS = 60;
const MAX_WAITING = 50;
const DAY_MS = 86_400_000;
/** The same person can be asked this often in a month, whatever became of the times before. */
const ASKS = 3;
/** A friend link remembers who sent it when the account that opens it is this new. */
const NEW_ACCOUNT_MS = 3 * DAY_MS;
const BY_HAND = 'Sign in with your own account first. Everybody shares this one.';

export interface Standing {
  tie: Tie;
  followsMe: boolean;
  asksMe: boolean;
  /** They blocked me. For the server only: to me they simply do not exist. */
  shut: boolean;
}
type Side = { acceptedAt: Date | null } | undefined;

function stand(mine: Side, theirs: Side, blocked = false, shut = false): Standing {
  if (blocked || shut) return { tie: blocked ? 'blocked' : 'none', followsMe: false, asksMe: false, shut };
  const followsMe = !!theirs?.acceptedAt;
  const tie = mine?.acceptedAt ? (followsMe ? 'friends' : 'following') : mine ? 'asked' : followsMe ? 'follower' : 'none';
  return { tie, followsMe, asksMe: !!theirs && !followsMe, shut };
}

/** How I stand to each of them, in two queries however many they are. */
export async function tiesOf(userId: string, ids: string[]): Promise<Map<string, Standing>> {
  if (!ids.length) return new Map();
  const [follows, blocks] = await Promise.all([
    prisma.follow.findMany({ where: { OR: [{ followerId: userId, followeeId: { in: ids } }, { followeeId: userId, followerId: { in: ids } }] } }),
    prisma.userBlock.findMany({ where: { OR: [{ blockerId: userId, blockedId: { in: ids } }, { blockedId: userId, blockerId: { in: ids } }] }, select: { blockerId: true, blockedId: true } }),
  ]);
  return new Map(ids.map((id) => [id, id === userId ? { tie: 'me', followsMe: false, asksMe: false, shut: false } : stand(
    follows.find((row) => row.followerId === userId && row.followeeId === id), follows.find((row) => row.followerId === id && row.followeeId === userId),
    blocks.some((row) => row.blockedId === id), blocks.some((row) => row.blockerId === id),
  )]));
}
export const tieOf = async (userId: string, id: string) => (await tiesOf(userId, [id])).get(id)!;

interface Change { was: Standing; now: Standing; me: Row; other: Row }

/** Me and somebody I may do something with. The guest account may not, and whoever blocked me looks like nobody. */
async function meet(userId: string, otherId: string) {
  if (userId === otherId) throw new SocialError('That’s you.');
  const people = await prisma.user.findMany({ where: { id: { in: [userId, otherId] } }, select: { ...personSelect, email: true, createdAt: true } });
  const me = people.find(({ id }) => id === userId);
  const other = people.find(({ id }) => id === otherId);
  if (!me || isSharedGuestAccount(me)) throw new SocialError(BY_HAND, 403);
  if (!other) throw new SocialError('We couldn’t find them.', 404);
  return { me, other };
}

/** The two rows between us, changed while nobody else can. `Friendship` ends up saying whether both follow each other. */
async function between(userId: string, otherId: string, change: (tx: Tx, was: Standing) => Promise<unknown>) {
  const key = pair(userId, otherId);
  const both = { OR: [{ followerId: userId, followeeId: otherId }, { followerId: otherId, followeeId: userId }] };
  const { was, now, ended } = await prisma.$transaction(async (tx) => {
    // Two people tapping at the same moment take turns, so the second one sees what the first one did.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`follow:${key.lowId}:${key.highId}`}, 0))`;
    const read = async () => {
      const rows = await tx.follow.findMany({ where: both });
      const blocks = await tx.userBlock.findMany({ where: { OR: [{ blockerId: userId, blockedId: otherId }, { blockerId: otherId, blockedId: userId }] }, select: { blockerId: true } });
      return stand(rows.find((row) => row.followerId === userId), rows.find((row) => row.followerId === otherId), blocks.some(({ blockerId }) => blockerId === userId), blocks.some(({ blockerId }) => blockerId === otherId));
    };
    const was = await read();
    await change(tx, was);
    const now = await read();
    let ended: { id: string }[] = [];
    if (now.tie === 'friends') {
      if (was.tie !== 'friends') await roomForOneMore(tx, userId, otherId);
      await tx.friendship.upsert({ where: { lowId_highId: key }, create: { ...key, requesterId: was.tie === 'follower' || was.asksMe ? otherId : userId, acceptedAt: new Date() }, update: {} });
    } else {
      await tx.friendship.deleteMany({ where: key });
      // Their chat was open because they were friends. Whoever writes next asks first.
      if (was.tie === 'friends') await tx.conversation.updateMany({ where: { directKey: directKey(userId, otherId), askedId: null }, data: { declinedAt: new Date() } });
      ended = await tx.pledge.updateManyAndReturn({ where: { status: { in: ['PROPOSED', 'ACTIVE'] }, AND: [{ members: { some: { userId } } }, { members: { some: { userId: otherId } } }] }, data: { status: 'ENDED' }, select: { id: true } });
    }
    return { was, now, ended };
  });
  for (const { id } of ended) await refreshPromise(id);
  return { was, now };
}

/** They follow from now on, or since when they already did. */
async function sayYes(tx: Tx, followerId: string, followeeId: string) {
  const acceptedAt = new Date();
  const { count } = await tx.follow.createMany({ data: [{ followerId, followeeId, acceptedAt }], skipDuplicates: true });
  if (!count) await tx.follow.updateMany({ where: { followerId, followeeId, acceptedAt: null }, data: { acceptedAt } });
}
const drop = (tx: Tx, followerId: string, followeeId: string) => tx.follow.deleteMany({ where: { followerId, followeeId } });

/** For both of them: whoever asked may have filled up since. */
async function roomForOneMore(tx: Tx, userId: string, otherId: string) {
  const full = async (id: string) => await tx.friendship.count({ where: { OR: [{ lowId: id }, { highId: id }] } }) >= MAX_FRIENDS;
  if (await full(userId)) throw new SocialError('You have as many friends here as fit. Remove somebody first.', 409);
  if (await full(otherId)) throw new SocialError('They have as many friends here as fit.', 409);
}
/** A no is quiet, so asking again has to end by itself. Counted before the question, not inside its transaction. */
async function notAgain(userId: string, otherId: string, byLink = false) {
  const { tie, followsMe, asksMe, shut } = await tieOf(userId, otherId);
  if (shut || asksMe || (tie !== 'none' && tie !== 'follower')) return;
  if (!byLink && !followsMe && (await prisma.socialProfile.findUnique({ where: { userId: otherId }, select: { open: true } }))?.open) return;
  if (!(await rateLimiterService.checkRateLimit(`ratelimit:people:ask:${userId}:${otherId}`, ASKS, 30 * DAY_MS / 1000)).allowed) throw new SocialError('You asked them a few times already. Give them some time.', 429);
}
/** Blocked either way there is nothing to follow; only the one I blocked myself gets a reason. */
function notBlocked({ tie, shut }: Standing) {
  if (shut) throw new SocialError('We couldn’t find them.', 404);
  if (tie === 'blocked') throw new SocialError('You blocked them. Unblock them first.', 409);
}
/** Both follow each other from now on. */
async function join(tx: Tx, userId: string, otherId: string) {
  await sayYes(tx, otherId, userId);
  await sayYes(tx, userId, otherId);
}
/** Waits for their yes. */
async function ask(tx: Tx, userId: string, otherId: string, was: Standing) {
  if (was.tie === 'asked') return;
  if (await tx.follow.count({ where: { followerId: userId, acceptedAt: null } }) >= MAX_WAITING) throw new SocialError('Too many people still have to answer. Give them a moment.', 409);
  await tx.follow.create({ data: { followerId: userId, followeeId: otherId } });
}

/** Tells them what I just did, once a day at most: following, stopping and following again is not news. */
async function announce({ was, now, me, other }: Change, byLink = false) {
  const name = firstName(me);
  const page = `/u/${me.username ?? me.id}`;
  const note = now.tie === was.tie ? null
    : now.tie === 'friends' ? { type: 'friend', title: `You and ${name} are friends now`, body: 'Make them a partner to see each other’s days.', ref: `${SOCIAL_PATH}?to=${me.id}` }
      : now.tie === 'following' ? { type: 'follow', title: `${name} follows you now`, body: 'Have a look, and follow back if you like.', ref: page }
        : now.tie === 'asked' && (byLink || now.followsMe) ? { type: 'follow_request', title: `${name} wants to be friends`, body: byLink ? 'They opened your link. Say yes if you know them.' : 'You follow them already. Say yes and you’re friends.', ref: '/people' }
        : now.tie === 'asked' ? { type: 'follow_request', title: `${name} wants to follow you`, body: 'Say yes, or be friends right away.', ref: '/people' }
          : null;
  if (now.tie === 'friends' && was.tie !== 'friends') checkBadgesLater(me.id, other.id);
  if (note) await tellOnce(other.id, me, note);
}
async function tellOnce(userId: string, from: Row, note: { type: string; title: string; body: string; ref: string }) {
  if (await prisma.notification.count({ where: { userId, actorId: from.id, type: note.type, createdAt: { gt: new Date(Date.now() - DAY_MS) } } })) return;
  await tell(userId, { ...note, actorId: from.id });
}

/** Follows, or asks when they like to say yes first. Following back asks too: they only said yes to being friends when they asked me. */
export async function follow(userId: string, otherId: string): Promise<Change> {
  const { me, other } = await meet(userId, otherId);
  if (isSharedGuestAccount(other)) throw new SocialError('Everybody shares that account, so there is nobody to follow.', 409);
  await notAgain(userId, otherId);
  const change = { me, other, ...await between(userId, otherId, async (tx, was) => {
    notBlocked(was);
    if (was.tie === 'friends' || was.tie === 'following') return;
    if (was.asksMe) return join(tx, userId, otherId);
    if (!was.followsMe && (await tx.socialProfile.findUnique({ where: { userId: otherId }, select: { open: true } }))?.open) return sayYes(tx, userId, otherId);
    await ask(tx, userId, otherId, was);
  }) };
  if (change.was.asksMe) await settled(userId, otherId, 'follow_request');
  await announce(change);
  return change;
}

/** Stops following, or takes back the question. They are not told. */
export async function unfollow(userId: string, otherId: string) {
  await meet(userId, otherId);
  const { was } = await between(userId, otherId, (tx) => drop(tx, userId, otherId));
  if (was.tie === 'asked') await settled(otherId, userId, 'follow_request');
}

/** Lets them follow me. `back`: and follows them too, because asking was their yes to that. */
export async function accept(userId: string, otherId: string, back: boolean): Promise<Change> {
  const { me, other } = await meet(userId, otherId);
  const change = { me, other, ...await between(userId, otherId, async (tx, was) => {
    if (!was.asksMe && !was.followsMe) throw new SocialError('That request is gone.', 404);
    if (was.tie === 'friends') return;
    if (was.asksMe) await (back ? join(tx, userId, otherId) : sayYes(tx, otherId, userId));
    // Let in before, as a follower only: being friends is a new question.
    else if (back) await ask(tx, userId, otherId, was);
  }) };
  await settled(userId, otherId, 'follow_request');
  if (change.now.tie === 'friends' || (change.now.tie === 'asked' && !change.was.asksMe)) await announce(change);
  else if (change.was.asksMe) await tellOnce(otherId, me, { type: 'follow_yes', title: `${firstName(me)} said yes`, body: `You follow ${firstName(me)} now.`, ref: `/u/${me.username ?? me.id}` });
  return change;
}

/** They are never told. */
export async function decline(userId: string, otherId: string) {
  await meet(userId, otherId);
  await between(userId, otherId, (tx, was) => (was.asksMe ? drop(tx, otherId, userId) : Promise.resolve()));
  await settled(userId, otherId, 'follow_request');
}

/** Removing somebody ends it both ways, so nothing is left that lets them back in. */
export async function part(userId: string, otherId: string) {
  await meet(userId, otherId);
  await between(userId, otherId, (tx) => Promise.all([drop(tx, userId, otherId), drop(tx, otherId, userId)]));
}

export async function block(userId: string, otherId: string) {
  await meet(userId, otherId);
  await between(userId, otherId, async (tx) => {
    await tx.userBlock.createMany({ data: [{ blockerId: userId, blockedId: otherId }], skipDuplicates: true });
    await drop(tx, userId, otherId);
    await drop(tx, otherId, userId);
  });
  await Promise.all([settled(userId, otherId, 'follow_request'), settled(otherId, userId, 'follow_request')]);
}

/** Back to nothing. The follows go once more, for blocks that were made elsewhere and left them. */
export async function unblock(userId: string, otherId: string) {
  await meet(userId, otherId);
  await between(userId, otherId, async (tx, was) => {
    if (was.tie !== 'blocked') return;
    await tx.userBlock.deleteMany({ where: { blockerId: userId, blockedId: otherId } });
    await drop(tx, userId, otherId);
    await drop(tx, otherId, userId);
  });
}

export async function report(userId: string, { userId: personId, reason, details, block: alsoBlock }: Extract<PeopleAction, { action: 'report' }>) {
  await meet(userId, personId);
  await prisma.personReport.create({ data: { reporterId: userId, personId, reason, details: details?.trim() || null } });
  if (alsoBlock) await block(userId, personId);
}

/** A link gets passed around, so opening one only asks. Its owner says yes. */
export async function befriendByLink(userId: string, code: string): Promise<Change> {
  const owner = await prisma.socialProfile.findUnique({ where: { friendCode: code }, select: { userId: true } });
  if (!owner) throw new SocialError('We couldn’t find them.', 404);
  const { me, other } = await meet(userId, owner.userId);
  // Many visitors share it: nobody could say yes for all of them.
  if (isSharedGuestAccount(other)) throw new SocialError('We couldn’t find them.', 404);
  await notAgain(userId, other.id, true);
  const change = { me, other, ...await between(userId, other.id, async (tx, was) => {
    notBlocked(was);
    if (was.tie === 'friends') return;
    if (was.asksMe) await join(tx, userId, other.id);
    else if (was.tie !== 'following') await ask(tx, userId, other.id, was);
    // The first link a new account opens is the one that brought it here.
    if (Date.now() - me.createdAt.getTime() < NEW_ACCOUNT_MS && other.createdAt < me.createdAt) {
      await lockProfile(tx, userId);
      await tx.socialProfile.updateMany({ where: { userId, invitedById: null }, data: { invitedById: other.id } });
    }
  }) };
  if (change.was.asksMe) await settled(userId, other.id, 'follow_request');
  await announce(change, true);
  return change;
}

/** What somebody did to somebody else, and how they stand now. */
export async function actOnPerson(userId: string, input: Exclude<PeopleAction, { action: 'badges-seen' }>) {
  switch (input.action) {
    case 'follow': await follow(userId, input.userId); break;
    case 'unfollow': await unfollow(userId, input.userId); break;
    case 'accept': await accept(userId, input.userId, input.back); break;
    case 'decline': await decline(userId, input.userId); break;
    case 'remove-follower': await part(userId, input.userId); break;
    case 'block': await block(userId, input.userId); break;
    case 'unblock': await unblock(userId, input.userId); break;
    case 'report': await report(userId, input); break;
  }
  const { tie, followsMe, asksMe } = await tieOf(userId, input.userId);
  return { tie, followsMe, asksMe };
}
