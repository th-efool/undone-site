'use client';

import { useEffect, useState } from 'react';
import { signOut, useSession } from 'next-auth/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { arrive, leave } from '@/src/client/repositories/deviceData';
import { myCardQuery } from '@/src/modules/social/shared/today/api';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';

/** Whoever is signed in here, for the account card on computers and the account sheet on phones. `open` asks for the live part. */
export function useAccount(open: boolean) {
  const { data: session, status } = useSession();
  const client = useQueryClient();
  const user = session?.user;
  const userId = user?.id;
  useEffect(() => { if (userId) arrive(userId); }, [userId]);

  // Everybody shares the guest account, so its days say nothing about this person.
  const mine = !!userId && !isSharedGuestAccount(user);
  const loading = status === 'loading';
  const { data: card, isError } = useQuery({ ...myCardQuery, enabled: open && mine });
  const [leaving, setLeaving] = useState(false);
  const goTo = (callbackUrl: string) => {
    setLeaving(true);
    void leave(userId).finally(() => signOut({ callbackUrl }));
  };

  const failed = isError && !card;
  const username = card?.person.username;
  return {
    // Until we know who it is, never take them for a guest: the card would swap under their hands.
    mine: mine || loading, loading, leaving, card, failed,
    name: card?.person.fullName ?? (user?.name?.trim() || 'Your account'),
    /** `@name`, or a blank that keeps its place until it is here. */
    handle: username ? `@${username}` : mine && !card && !failed ? '\u00a0' : null,
    image: card ? card.person.image : user?.image ?? null,
    /** Asks a moment early, when somebody reaches for the button. */
    warm: () => { if (mine) void client.prefetchQuery(myCardQuery); },
    logOut: () => goTo('/'),
    /** The sign-in page sends signed-in people home, so a guest is signed out first. */
    signIn: () => goTo('/auth'),
  };
}
export type Account = ReturnType<typeof useAccount>;
