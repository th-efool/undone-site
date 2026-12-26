import type { Prisma } from '@/generated/prisma/client';

/** Removed from this cohort, or blocked by whoever made it. */
export class TurnedAway extends Error {
  constructor() { super('You can’t join this cohort.'); }
}

/** Somebody who is in already stays in, until they are removed. */
export async function turnedAway(db: Pick<Prisma.TransactionClient, 'cohort'>, cohortId: string, userId: string): Promise<boolean> {
  return (await db.cohort.count({
    where: { id: cohortId, members: { none: { userId } }, OR: [{ removals: { some: { userId } } }, { creator: { blockedUsers: { some: { blockedId: userId } } } }] },
  })) > 0;
}
