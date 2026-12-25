import { usernameService } from '@/src/modules/auth-user/server/user/username.service';
import { SocialError } from '@/src/modules/social/server/people';
import { LIMITS, USERNAME } from '@/src/modules/social/shared/people';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';

const TAKEN = 'Somebody already has that one.';
const clean = (name: string) => name.trim().replace(/^@+/, '').toLowerCase();

/** Why somebody can't have a username, or null when they can. Our own words count as taken. */
export async function nameTrouble(userId: string, asked: string): Promise<string | null> {
  const name = clean(asked);
  if (name.length < LIMITS.username.min) return `At least ${LIMITS.username.min} letters.`;
  if (name.length > LIMITS.username.max) return `At most ${LIMITS.username.max} letters.`;
  if (!/^[a-z0-9_]+$/.test(name)) return 'Only letters from a to z, numbers and _.';
  if (!USERNAME.test(name)) return 'It can’t start or end with _.';
  // Pages also open by id, so an id is never free.
  const [{ available }, id] = await Promise.all([usernameService.checkAvailability(name, userId), prisma.user.findUnique({ where: { id: name }, select: { id: true } })]);
  return available && !id ? null : TAKEN;
}

export async function claimName(userId: string, asked: string) {
  const why = await nameTrouble(userId, asked);
  if (why) throw new SocialError(why, why === TAKEN ? 409 : 400);
  await usernameService.claimUsername(userId, clean(asked)).catch((error) => {
    // Taken between the question and the answer.
    if (error?.status === 409) throw new SocialError(TAKEN, 409);
    throw error;
  });
}
