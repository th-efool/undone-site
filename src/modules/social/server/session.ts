import 'server-only';
import { cookies } from 'next/headers';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';

/** The learner's time zone, as their browser last said it (`DashboardShell`). */
export const timeZoneOf = async () => {
  const value = (await cookies()).get('tz')?.value;
  return value ? decodeURIComponent(value) : undefined;
};

/** Whoever is signed in. `guest` is the shared account: many visitors at once, so whoever befriends it is asked first. */
export async function socialUser() {
  const user = await getUser();
  return user?.id ? { id: user.id, guest: isSharedGuestAccount(user) } : null;
}
