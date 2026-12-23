'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import type { Person } from '@/src/modules/social/shared/contracts';
import { Face } from '@/src/modules/social/shared/face/Face';
import { useAct } from './useSocial';
import styles from './FriendInvite.module.css';

/** Where a friend's link lands. */
export function FriendInvite({ code, friend, isLoggedIn }: { code: string; friend: Person; isLoggedIn: boolean }) {
  const router = useRouter();
  const { act, busy } = useAct();
  const [leaving, setLeaving] = useState(false);
  const accept = async () => {
    if (!isLoggedIn) {
      router.push(creationSignInUrl(`/friend/${encodeURIComponent(code)}`));
      return;
    }
    if (await act({ action: 'befriend', code })) {
      setLeaving(true);
      router.push('/body-doubling');
    }
  };
  return (
    <main className={styles.page}>
      <div className={styles.words}>
        <Face person={friend} />
        <h1>{friend.name} wants to learn <em>next to you</em></h1>
        <p>You each learn your own thing, a few minutes at a time. It’s just easier when somebody you like is at it too.</p>
        <button type="button" disabled={busy || leaving} onClick={accept}>{isLoggedIn ? `Join ${friend.name}` : `Sign in and join ${friend.name}`}</button>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed picture of the site's own */}
      <img className={styles.photo} src="/images/landing/coffee-break.webp" alt="" />
    </main>
  );
}
