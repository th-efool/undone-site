'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import type { Person } from '@/src/modules/social/shared/contracts';
import type { Look } from '@/src/modules/social/shared/look';
import { Creature } from '@/src/modules/social/shared/creature/Creature';
import { TODAY_PATH } from '@/src/modules/social/shared/today/api';
import { useAct } from '@/src/modules/social/shared/useSocial';
import styles from './FriendInvite.module.css';

/** Where a friend's link lands. */
export function FriendInvite({ code, friend, isLoggedIn }: { code: string; friend: Person & { look: Look }; isLoggedIn: boolean }) {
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
      router.push(TODAY_PATH);
    }
  };
  return (
    <main className={styles.page}>
      <div className={styles.words}>
        <h1>{friend.name} saved you <em>a spot</em></h1>
        <p>Learn anything for a few minutes and your creature wakes up. Every day you both do adds a bead to a bracelet that’s only yours.</p>
        <button type="button" disabled={busy || leaving} onClick={accept}>{isLoggedIn ? `Join ${friend.name}` : `Sign in and join ${friend.name}`}</button>
      </div>
      <div className={styles.stage} aria-hidden="true"><Creature look={friend.look} mood="happy" /><Creature look={{ shape: 'bean', color: 'blue' }} outline plus /></div>
    </main>
  );
}
