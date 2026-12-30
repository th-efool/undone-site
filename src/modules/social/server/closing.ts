import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { BEADS } from '@/src/modules/social/shared/bracelet';
import { dayIn } from '@/src/modules/social/shared/rules';
import { loadBracelets } from './bracelets';
import { postBetween } from './cards';
import { addMoments, bookXp, firstName, later, lockProfile, pair, personSelect, tell } from './people';

/**
 * Beads are worked out and not stored, so somebody has to notice when the last one is on: whoever just did their day, or sat next to a friend.
 * Both get a moment and XP, and their chat gets the finished bracelet. Running it twice changes nothing.
 */
export async function closeBracelets(userId: string) {
  const [me, links] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { ...personSelect, socialProfile: { select: { timezone: true } } } }),
    prisma.friendship.findMany({ where: { partnerAt: { not: null }, OR: [{ lowId: userId }, { highId: userId }] } }),
  ]);
  if (!links.length) return;
  const zone = me.socialProfile?.timezone ?? 'UTC';
  const today = dayIn(zone);
  const bracelets = await loadBracelets(userId, links.map((link) => ({ id: link.lowId === userId ? link.highId : link.lowId, since: link.acceptedAt!, word: link.word })), today, zone);
  for (const [friendId, { beads, finished, word }] of bracelets) {
    if (beads.length < BEADS || beads.at(-1)!.day !== today) continue;
    const { lowId, highId } = pair(userId, friendId);
    const count = finished + 1;
    const id = `${lowId}:${highId}:${count}`;
    let ref: string | undefined;
    for (const [one, other] of [[lowId, highId], [highId, lowId]]) {
      await prisma.$transaction(async (tx) => {
        await lockProfile(tx, one);
        const isNew = (await addMoments(tx, one, [{ kind: 'BRACELET', key: `BRACELET:${id}`, data: { count, friendId: other } }])).length > 0;
        await bookXp(tx, one, 'bracelet', id);
        // The first of the two rows decides, so there is one card however often this runs.
        if (one === lowId && isNew) ref = await postBetween(tx, userId, friendId, 'We finished a bracelet', { card: 'bracelet', id, count, word, beads: beads.map(({ kind }) => kind) });
      });
    }
    if (ref) await tell(friendId, { type: 'bracelet', actorId: userId, title: `You and ${firstName(me)} finished a bracelet`, body: 'Every bead a day you both did.', ref });
  }
}
export const closeBraceletsLater = (...userIds: string[]) => later('closing bracelets', async () => { for (const id of new Set(userIds)) await closeBracelets(id); });
