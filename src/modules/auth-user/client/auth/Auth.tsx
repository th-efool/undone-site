'use client';

import { useEffect, useState } from 'react';
import { signOut, useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { LoadingScreen } from '@/src/client/components/global/LoadingScreen/LoadingScreen';
import { reportRuntimeError } from '@/src/client/feedback/site-failures';
import { buildDiagnostics } from '@/src/client/feedback/SiteFailureBridge';
import styles from './Auth.module.css';
import { AuthStory } from './authStory/AuthStory';
import { AuthForm } from './authForm/authForm';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { safeReturnTo } from '@/src/modules/auth-user/shared/auth/returnTo';

const REDIRECT_TS_KEY = 'undone_auth_redirect_ts';
const LOOP_WINDOW_MS = 6000;
const STALL_MS = 3500;

export function Auth({ returnTo = '/home', allowAuthenticatedRedirect = true, signInError = null }: { returnTo?: string; allowAuthenticatedRedirect?: boolean; signInError?: string | null }) {
  const destination = safeReturnTo(returnTo);
  const { status, data: session } = useSession();
  // Making a cohort needs an account of one's own.
  const ownOnly = destination.startsWith('/quest/');
  const router = useRouter();
  const [redirectStalled, setRedirectStalled] = useState(false);

  useEffect(() => {
    if (status !== 'authenticated' || !allowAuthenticatedRedirect) return;

    let loopDetected = false;
    try {
      const now = Date.now();
      const prev = Number(sessionStorage.getItem(REDIRECT_TS_KEY) || '0');
      if (prev && now - prev < LOOP_WINDOW_MS) {
        loopDetected = true;
      } else {
        sessionStorage.setItem(REDIRECT_TS_KEY, String(now));
      }
    } catch {
      // Ignore sessionStorage restrictions.
    }

    if (loopDetected) {
      setRedirectStalled(true);
      reportRuntimeError({
        signature: 'auth-redirect-loop',
        message: 'Sign-in redirect stalled.',
        detail: 'Your session bounced back to sign-in. Open your workspace or reset your session.',
        diagnostics: buildDiagnostics('AuthRedirectLoop', `destination=${destination}`),
      });
      return;
    }

    router.replace(destination);
    const stallTimer = window.setTimeout(() => {
      setRedirectStalled(true);
      reportRuntimeError({
        signature: 'auth-redirect-stall',
        message: 'Taking longer than usual to open your workspace.',
        detail: 'Use Open workspace or Sign out & retry below.',
        diagnostics: buildDiagnostics('AuthRedirectStall', `destination=${destination}`),
      });
    }, STALL_MS);

    return () => window.clearTimeout(stallTimer);
  }, [status, router, destination, allowAuthenticatedRedirect]);

  if (status === 'loading') {
    return (
      <div className={styles.loading}>
        <div className={styles.spinner} />
      </div>
    );
  }

  if (status === 'authenticated' && allowAuthenticatedRedirect) {
    if (!redirectStalled) {
      return (
        <div className={styles.loading} role="status" aria-label="Opening your workspace">
          <div className={styles.spinner} />
        </div>
      );
    }

    return (
      <section className={styles.loading} role="alert">
        <div style={{ maxWidth: '380px', textAlign: 'center', display: 'grid', gap: '12px', padding: '20px' }}>
          <strong>Having trouble opening your workspace</strong>
          <p style={{ margin: 0, fontSize: '14px', opacity: 0.8 }}>
            Your browser stayed on sign-in instead of opening {destination}.
          </p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => window.location.assign(destination)}>
              Open workspace
            </button>
            <button
              type="button"
              onClick={() => {
                try { sessionStorage.removeItem(REDIRECT_TS_KEY); } catch {}
                void signOut({ redirectTo: `/auth?returnTo=${encodeURIComponent(destination)}` });
              }}
            >
              Sign out &amp; retry
            </button>
          </div>
        </div>
      </section>
    );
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
