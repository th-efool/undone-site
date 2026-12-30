'use client';

import { useFailureToast } from '@/src/client/hooks/useFailureToast';
import { useRef, useState, type KeyboardEvent } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { safeReturnTo } from '@/src/modules/auth-user/shared/auth/returnTo';
import { wobble } from '@/src/client/feel/bursts';
import { flickThrough } from '@/src/client/feel/flickThrough';
import { buzz } from '@/src/client/feel/still';
import { triggerHaptic } from '@/src/client/utils/haptics';
import styles from './authForm.module.css';
import { AuthProviders } from './authProviders';
import { AuthDivider } from './authDivider';
import { AuthInput } from './authInput';
import { AuthButton } from './authButton';
import { AuthLegal } from './authLegal';

export function AuthForm({ returnTo = '/home', guests = true }: { returnTo?: string; guests?: boolean }) {
  // Phones open on log in, wide screens on sign up. The form only ever mounts in the browser, after the session check.
  const [activeTab, setActiveTab] = useState<'signup' | 'login'>(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(max-width: 768px)')?.matches ? 'login' : 'signup',
  );
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Sign Up form state
  const [email, setEmail] = useState('');
  const [signUpPassword, setSignUpPassword] = useState('');

  const [pending, setPending] = useState(false);
  const [pendingKind, setPendingKind] = useState<'form' | 'guest' | 'oauth' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const actionFailure = error && /unavailable|network error/i.test(error) ? error : null;
  useFailureToast(actionFailure, actionFailure ?? 'Sign-in is unavailable. Your form is kept; please retry.', 'Auth');
  const signingIn = useRef(false);
  const formRef = useRef<HTMLElement>(null);
  const fieldsWrapRef = useRef<HTMLDivElement>(null);
  const signUpPassRef = useRef<HTMLInputElement>(null);
  const loginPassRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const isSignUp = activeTab === 'signup';

  const fail = (message: string) => {
    setError(message);
    setPending(false);
    setPendingKind(null);
    signingIn.current = false;
    triggerHaptic('warning');
    if (formRef.current) wobble(formRef.current);
  };

  const guestSignIn = async () => {
    if (signingIn.current) return;
    signingIn.current = true;
    setPending(true);
    setPendingKind('guest');
    setError(null);
    triggerHaptic('light');
    try {
      const result = await signIn('credentials', {
        email: 'guest@undone.com',
        redirect: false,
        redirectTo: safeReturnTo(returnTo),
      });
      if (!result?.ok || result.error) {
        fail(
          result?.code === 'unavailable'
            ? 'Sign-in is unavailable right now: our account service is not responding. Please try again in a few minutes.'
            : 'Guest sign-in could not create a saved account. Try again or use GitHub or Slack.',
        );
        return;
      }
      triggerHaptic('success');
      router.replace(safeReturnTo(returnTo));
    } catch {
      fail('Sign-in is unavailable. Please retry.');
    }
  };

  const handleCredentialsSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signingIn.current || !identifier.trim() || !password) return;
    signingIn.current = true;
    setPending(true);
    setPendingKind('form');
    setError(null);
    triggerHaptic('light');
    try {
      const result = await signIn('credentials', {
        email: identifier.trim(),
        password,
        redirect: false,
        redirectTo: safeReturnTo(returnTo),
      });
      if (!result?.ok || result.error) {
        fail(
          result?.code === 'too_many'
            ? 'Too many tries. Wait 15 minutes, then try again.'
            : 'Invalid email/username or password. Please check your credentials and try again.',
        );
        return;
      }
      triggerHaptic('success');
      router.replace(safeReturnTo(returnTo));
    } catch {
      fail('Sign-in is unavailable. Please retry.');
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signingIn.current) return;

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      fail('A valid email address is required.');
      return;
    }

    if (!signUpPassword || signUpPassword.length < 8) {
      fail('Password must be at least 8 characters long.');
      return;
    }

    signingIn.current = true;
    setPending(true);
    setPendingKind('form');
    setError(null);
    triggerHaptic('light');

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          password: signUpPassword,
        }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        fail(data?.error || 'Failed to create account. Please check your information and try again.');
        return;
      }

      // Automatically sign in with credentials upon registration
      const authIdentifier = data?.user?.username || cleanEmail;
      const signInResult = await signIn('credentials', {
        email: authIdentifier,
        password: signUpPassword,
        redirect: false,
        redirectTo: safeReturnTo(returnTo),
      });

      if (!signInResult?.ok || signInResult.error) {
        setActiveTab('login');
        setIdentifier(authIdentifier);
        fail('Account created! Please log in with your password.');
        return;
      }

      triggerHaptic('success');
      router.replace(safeReturnTo(returnTo));
    } catch {
      fail('Registration failed due to a network error. Please try again.');
    }
  };

  const switchMode = (next: 'signup' | 'login') => {
    if (next === activeTab || pending) return;
    buzz(8);
    if (next === 'login' && email.trim() && !identifier.trim()) setIdentifier(email.trim());
    if (next === 'signup' && identifier.trim() && !email.trim()) setEmail(identifier.trim());
    setActiveTab(next);
    setError(null);
  };

  const switchTab = () => switchMode(isSignUp ? 'login' : 'signup');

  const onTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = isSignUp ? 'login' : 'signup';
    switchMode(next);
    const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    tabs[next === 'signup' ? 0 : 1]?.focus();
  };

  const remain = Math.max(0, 8 - signUpPassword.length);

  return (
    <aside ref={formRef} className={styles.form}>
      <h1 className={styles.title}>{isSignUp ? 'Create your account' : 'Welcome back'}</h1>

      <div className={styles.modeTabs} role="tablist" aria-label="Account mode" data-mode={activeTab} onKeyDown={onTabKeyDown}>
        <span className={styles.modeThumb} aria-hidden="true" />
        <button type="button" role="tab" aria-selected={isSignUp} tabIndex={isSignUp ? 0 : -1} disabled={pending} onClick={() => switchMode('signup')}>
          Create account
        </button>
        <button type="button" role="tab" aria-selected={!isSignUp} tabIndex={!isSignUp ? 0 : -1} disabled={pending} onClick={() => switchMode('login')}>
          Log in
        </button>
      </div>

      <section className={styles.oauth}>
        <AuthProviders returnTo={safeReturnTo(returnTo)} disabled={pending} onStart={() => { setPending(true); setPendingKind('oauth'); }} />
      </section>

      <section className={styles.divider}>
        <AuthDivider />
      </section>

      <div
        ref={fieldsWrapRef}
        className={styles.fieldsWrap}
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch' || pending) return;
          const target = e.target as HTMLElement;
          if (target instanceof HTMLInputElement && target.value && document.activeElement === target) return;
          flickThrough(e, fieldsWrapRef.current, (by) => {
            if (by > 0 && isSignUp) switchMode('login');
            else if (by < 0 && !isSignUp) switchMode('signup');
          }, { canPrev: !isSignUp, canNext: isSignUp });
        }}
      >
        {isSignUp ? (
          <form onSubmit={handleSignUp} className={styles.fields}>
            <AuthInput
              label="Email"
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              enterKeyHint="next"
              placeholder="you@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onEnterNext={() => signUpPassRef.current?.focus()}
              disabled={pending}
            />
            <AuthInput
              inputRef={signUpPassRef}
              label="Password"
              type="password"
              name="new-password"
              autoComplete="new-password"
              enterKeyHint="done"
              placeholder="At least 8 characters"
              value={signUpPassword}
              onChange={(e) => setSignUpPassword(e.target.value)}
              disabled={pending}
            />
            {signUpPassword.length > 0 && (
              <p className={styles.hint} data-ready={remain === 0 || undefined} aria-live="polite">
                {remain > 0 ? `${remain} more character${remain === 1 ? '' : 's'} needed` : '8+ characters ready'}
              </p>
            )}
            <AuthButton
              disabled={pending || !email.trim() || !signUpPassword || signUpPassword.length < 8}
              loading={pending && pendingKind === 'form'}
            >
              Start learning <ArrowRight size={18} aria-hidden="true" />
            </AuthButton>
          </form>
        ) : (
          <form onSubmit={handleCredentialsSignIn} className={styles.fields}>
            <AuthInput
              label="Email or Username"
              type="text"
              name="username"
              autoComplete="username"
              inputMode="email"
              enterKeyHint="next"
              placeholder="Email or username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              onEnterNext={() => loginPassRef.current?.focus()}
              disabled={pending}
            />
            <AuthInput
              inputRef={loginPassRef}
              label="Password"
              type="password"
              name="password"
              autoComplete="current-password"
              enterKeyHint="done"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={pending}
            />
            <AuthButton disabled={pending || !identifier.trim() || !password} loading={pending && pendingKind === 'form'}>
              Log in <ArrowRight size={18} aria-hidden="true" />
            </AuthButton>
          </form>
        )}
      </div>

      {guests && (
        <button type="button" className={styles.guest} disabled={pending} onClick={guestSignIn}>
          {pending && pendingKind === 'guest' && <span className={styles.guestSpin} aria-hidden="true" />}
          Continue as guest
        </button>
      )}

      {/* The toast already announces an outage; phones also keep it in view above the fields. */}
      {error && (
        <p role={actionFailure ? undefined : 'alert'} className={styles.error} data-toasted={actionFailure ? '' : undefined}>
          {error}
        </p>
      )}

      <p className={styles.footerText}>
        {isSignUp ? 'Already have an account?' : 'New to Undone?'}{' '}
        <button type="button" className={styles.footerLink} disabled={pending} onClick={switchTab}>
          {isSignUp ? 'Log in' : 'Create an account'}
        </button>
      </p>

      <section className={styles.legal}>
        <AuthLegal />
      </section>
    </aside>
  );
}
