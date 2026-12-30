'use client';

import { useEffect } from 'react';
import { signOut, useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { LoadingScreen } from '@/src/client/components/global/LoadingScreen/LoadingScreen';
import styles from './Auth.module.css';
import { AuthStory } from './authStory/AuthStory';
import { AuthForm } from './authForm/authForm';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { safeReturnTo } from '@/src/modules/auth-user/shared/auth/returnTo';

export function Auth({ returnTo = '/home', allowAuthenticatedRedirect = true, signInError = null }: { returnTo?: string; allowAuthenticatedRedirect?: boolean; signInError?: string | null }) {
  const destination = safeReturnTo(returnTo);
  const { status, data: session } = useSession();
  // Making a cohort needs an account of one's own.
  const ownOnly = destination.startsWith('/quest/');
  const router = useRouter();

  useEffect(() => {
    if (status === 'authenticated' && allowAuthenticatedRedirect) {
      router.replace(destination);
    }
  }, [status, router, destination, allowAuthenticatedRedirect]);

  if (status === 'loading') {
    return (
      <div className={styles.loading}>
        <div className={styles.spinner} />
      </div>
    );
  }

  if (status === 'authenticated' && allowAuthenticatedRedirect) {
    return null;
  }

  return (
    <section className={styles.auth}>
      <LoadingScreen className={styles.curtain} />
      <div className={styles.showcase}>
        <AuthStory />
      </div>
      <aside className={styles.panel}>
        {signInError && <p role="alert" className={styles.notice}>{signInError}</p>}
        {ownOnly && (status !== 'authenticated' || isSharedGuestAccount(session?.user)) && <p className={styles.notice}>Make an account first, so your cohort is only yours. Your words are saved.</p>}
        {status === 'authenticated' && !allowAuthenticatedRedirect && !isSharedGuestAccount(session?.user) && <p className={styles.notice}>Your session has no saved account. Sign out, then sign in again to save your draft.
          <button type="button" onClick={() => signOut({ redirectTo: `/auth?returnTo=${encodeURIComponent(destination)}` })}>Sign out and retry</button>
        </p>}
        <AuthForm returnTo={destination} guests={!ownOnly} />
      </aside>
    </section>
  );
}
