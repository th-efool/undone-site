'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { LogOut, Presentation, Settings, UserRound, UserSearch } from 'lucide-react';
import { signOut, useSession } from 'next-auth/react';
import { arrive, leave } from '@/src/client/repositories/deviceData';
import { HomeSheet } from './HomeSheet';
import styles from './AccountButton.module.css';

/** The mobile counterpart of the sidebar's ProfilePill. */
export function AccountButton() {
  const { data: session } = useSession();
  const [imageFailed, setImageFailed] = useState(false);
  const user = session?.user;
  const userId = user?.id;
  useEffect(() => { if (userId) arrive(userId); }, [userId]);

  const logOut = () => {
    void leave(userId).finally(() => signOut({ callbackUrl: '/' }));
  };

  return (
    <HomeSheet
      title={user?.name || 'Your account'}
      description={user?.email || undefined}
      trigger={
        <button type="button" className={styles.account} aria-label="Your account">
          {user?.image && !imageFailed ? (
            <Image src={user.image} alt="" width={44} height={44} unoptimized onError={() => setImageFailed(true)} />
          ) : (
            <span aria-hidden="true">{(user?.name || 'U').charAt(0).toUpperCase()}</span>
          )}
        </button>
      }
    >
      <Link href="/u" className={styles.item}><UserRound size={20} aria-hidden="true" />Your profile</Link>
      <Link href="/people" className={styles.item}><UserSearch size={20} aria-hidden="true" />Find people</Link>
      <Link href="/cohort/manage" className={styles.item}><Presentation size={20} aria-hidden="true" />Cohorts you run</Link>
      <Link href="/settings" className={styles.item}><Settings size={20} aria-hidden="true" />Settings</Link>
      <button type="button" className={styles.item} onClick={logOut}>
        <LogOut size={20} aria-hidden="true" />
        Log out
      </button>
    </HomeSheet>
  );
}
