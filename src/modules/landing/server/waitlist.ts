import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { CONSENT, type Signup } from '../shared/waitlist';
import { countTry } from '@/src/server/infrastructure/rateLimit';

/** 60 an hour, because a whole campus can share one address. */
export const mayJoin = (ip: string): Promise<boolean> => countTry('waitlist', ip, 60);

/** Signing up twice is fine. A new number for a known email is a new row: a stranger can never replace someone's number. */
export async function join(signup: Signup): Promise<void> {
  await prisma.waitlistSignup.createMany({ data: [{ ...signup, consent: CONSENT.version }], skipDuplicates: true });
}
