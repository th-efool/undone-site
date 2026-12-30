import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { cleanWord } from '@/src/modules/social/shared/bracelet';
import { MAX_PARTNERS, QUIET_NO_DAYS, partnerState, promptShown, readPrompts, type PromptKind } from '@/src/modules/social/shared/partners';
import { maySee, readPrivacy } from '@/src/modules/social/shared/people';
import { dayIn } from '@/src/modules/social/shared/rules';
import { SocialError, firstName, friendOf, lockProfile, pair, personSelect, settled, tell, type Tx } from './people';

const DAY_MS = 86_400_000;

/**
 * Makes a friend my partner, or ends it. It takes both: the first one asks, the second one's yes starts it, and two who ask each other need no
 * question. A no, taking it back and ending it tell nobody. The bracelet stays either way.
 */
export async function setPartner(userId: string, friendId: string, on: boolean): Promise<{ message?: string }> {
  const friend = await friendOf(userId, friendId);
  const name = firstName(friend);
  const done = await prisma.$transaction(async (tx) => {
    // Always the same order, so that two who ask each other at once wait for each other instead of blocking.
    const profiles = new Map<string, Awaited<ReturnType<typeof lockProfile>>>();
    for (const id of [userId, friendId].sort()) profiles.set(id, await lockProfile(tx, id));
    const where = { lowId_highId: pair(userId, friendId) };
    const row = await tx.friendship.findUnique({ where });
    if (!row?.acceptedAt) throw new SocialError('You two are not friends yet.', 403);
    const state = partnerState(row, userId);
    const theyAsked = !row.partnerAt && row.partnerById === friendId;
    if (!on) {
      if (state === 'partner') await tx.friendship.update({ where, data: { partnerAt: null, partnerById: null, partnerNoId: userId } });
      else if (state === 'asked') await tx.friendship.update({ where, data: { partnerById: null } });
      else if (theyAsked) await tx.friendship.update({ where, data: { partnerNoId: userId } });
      return null;
    }
    if (state === 'partner' || state === 'asked') return null;
    for (const id of [userId, friendId]) {
      if (!maySee('friends', readPrivacy(profiles.get(id)!.privacy).days)) throw new SocialError(id === userId ? 'Your days are only for you. Let friends see them first, under “Who sees what”.' : `${name} keeps their days to themselves.`, 403);
    }
    await roomFor(tx, userId, 'You have as many partners as fit. Take somebody off first.');
    if (theyAsked) {
      await roomFor(tx, friendId, `${name} has as many partners as fit.`, true);
      await tx.friendship.update({ where, data: { partnerAt: new Date(), partnerNoId: null } });
      return { kind: 'yes' as const };
    }
    // Asked, taken back and asked again is a doorbell; after a no it stays quiet for longer.
    const quiet = !!row.partnerAskedAt && Date.now() - row.partnerAskedAt.getTime() < (row.partnerNoId === friendId ? QUIET_NO_DAYS : 1) * DAY_MS;
    await tx.friendship.update({ where, data: { partnerById: userId, ...(!quiet && { partnerAskedAt: new Date(), partnerNoId: null }) } });
    return { kind: quiet ? 'quiet' as const : 'asked' as const };
  });
  if (!on || done?.kind === 'yes') await settled(userId, friendId, 'partner_ask');
  if (!on) await settled(friendId, userId, 'partner_ask');
  if (!done) return {};
  const me = done.kind === 'quiet' ? null : firstName(await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: personSelect }));
  if (done.kind === 'yes') {
    await tell(friendId, { type: 'partner', actorId: userId, title: `You and ${me} are partners now`, body: 'Your bracelet has begun.' });
    return { message: `You and ${name} are partners now.` };
  }
  if (done.kind === 'asked') await tell(friendId, { type: 'partner_ask', actorId: userId, title: `${me} wants you as a study partner`, body: 'You’d see each other’s days, and may nudge each other.' });
  return { message: `We asked ${name}.` };
}
/** Whoever I asked and who has not answered takes a place too; for the other one only partners count. */
async function roomFor(tx: Tx, userId: string, full: string, partnersOnly = false) {
  const mine = { OR: [{ lowId: userId }, { highId: userId }] };
  const taken = await tx.friendship.count({ where: { AND: [mine, partnersOnly ? { partnerAt: { not: null } } : { OR: [{ partnerAt: { not: null } }, { partnerById: userId }] }] } });
  if (taken >= MAX_PARTNERS) throw new SocialError(full, 409);
}

/** What our bracelet says. Both of us can change it. */
export async function setWord(userId: string, friendId: string, word: string) {
  await friendOf(userId, friendId);
  await prisma.friendship.update({ where: { lowId_highId: pair(userId, friendId) }, data: { word: cleanWord(word) || null } });
  return {};
}

/** A popup was shown, so it keeps quiet for a while. */
export async function setPrompted(userId: string, kind: PromptKind, did: boolean) {
  await prisma.$transaction(async (tx) => {
    const { prompts, timezone } = await lockProfile(tx, userId);
    await tx.socialProfile.update({ where: { userId }, data: { prompts: { ...promptShown(readPrompts(prompts), kind, dayIn(timezone), did) } } });
  });
  return {};
}
