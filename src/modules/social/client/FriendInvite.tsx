'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import type { Person } from '@/src/modules/social/shared/contracts';
import type { Look } from '@/src/modules/social/shared/look';
import { Picture } from '@/src/modules/social/shared/picture/Picture';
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
        <p>You take one photo a day together. Learn anything for a few minutes and you’re in it, in colour. Until then you’re only a sketch.</p>
        <button type="button" disabled={busy || leaving} onClick={accept}>{isLoggedIn ? `Join ${friend.name}` : `Sign in and join ${friend.name}`}</button>
      </div>
      <div className={styles.photo}><Picture place={friend.look.place} me={0} always people={[{ id: friend.id, name: friend.name, look: { ...friend.look, company: null } }, { id: 'me', name: 'You', pencil: true, look: { face: 'short', outfit: 'coat', company: null, place: friend.look.place } }]} /></div>
    </main>
  );
}
