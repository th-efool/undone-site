import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import type { Companion, Sitting } from '@/src/modules/social/shared/contracts';
import { blockedWith, firstName, friendOf, lockProfile, personSelect, tell, toPerson } from './people';

/** No sign of life for this long, and somebody is no longer learning. The player speaks up every four minutes at most. */
export const HERE_MS = 6 * 60_000;
const MOST = 3;
/** Coming back within this time is the same visit; nobody is told twice. */
const VISIT_MS = 3 * 3_600_000;

export const isHere = (row: { learningSince: Date | null; seenAt: Date | null }, now: Date) =>
  !!row.learningSince && !!row.seenAt && now.getTime() - row.seenAt.getTime() < HERE_MS;

/** The player says somebody is learning; the answer is who sits next to them. */
export async function sit(userId: string, input: { withId?: string; timeZone?: string }): Promise<Sitting> {
  const now = new Date();
  const friend = input.withId && input.withId !== userId ? await friendOf(userId, input.withId).catch(() => null) : null;

  const { since, arrived } = await prisma.$transaction(async (tx) => {
    const before = await lockProfile(tx, userId, input.timeZone);
    const goesOn = isHere(before, now);
    const learningWith = friend?.id ?? null;
    const since = goesOn ? before.learningSince! : now;
    await tx.socialProfile.update({
      where: { userId },
      data: { learningSince: since, seenAt: now, learningWith },
    });
    return { since, arrived: !!friend && (!goesOn || before.learningWith !== friend.id) };
  });
  const told = arrived && friend && await prisma.notification.count({ where: { userId: friend.id, actorId: userId, type: 'beside', createdAt: { gt: new Date(now.getTime() - VISIT_MS) } } });
  if (arrived && friend && !told) {
    const me = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: personSelect });
    await tell(friend.id, { type: 'beside', actorId: userId, title: `${firstName(me)} is learning next to you`, body: 'They just sat down.' });
  }

  const [self, rows, blocked] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: personSelect }),
    prisma.socialProfile.findMany({
      where: {
        OR: [
          ...(friend ? [{ userId: friend.id }] : []),
          {
            learningWith: userId, seenAt: { gt: new Date(now.getTime() - HERE_MS) },
            user: { OR: [{ friendshipsLow: { some: { highId: userId, acceptedAt: { not: null } } } }, { friendshipsHigh: { some: { lowId: userId, acceptedAt: { not: null } } } }] },
          },
        ],
      },
      include: { user: { select: personSelect } }, take: MOST + 1,
    }),
    blockedWith(userId),
  ]);
  return {
    me: toPerson(self), since: since.toISOString(),
    companions: rows.filter((row) => !blocked.has(row.userId)).slice(0, MOST)
      .map((row): Companion => ({ person: toPerson(row.user), since: isHere(row, now) ? row.learningSince!.toISOString() : null })),
  };
}

/** They closed the player. */
export async function standUp(userId: string) {
  await prisma.socialProfile.updateMany({ where: { userId }, data: { learningSince: null, seenAt: null, learningWith: null } });
}
