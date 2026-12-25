'use client';

import { useFailureToast } from '@/src/client/hooks/useFailureToast';
import { useRef, useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { safeReturnTo } from '@/src/modules/auth-user/shared/auth/returnTo';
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
  const [error, setError] = useState<string | null>(null);
  const actionFailure = error && /unavailable|network error/i.test(error) ? error : null;
  useFailureToast(actionFailure, actionFailure ?? 'Sign-in is unavailable. Your form is kept; please retry.', 'Auth');
  const signingIn = useRef(false);
  const router = useRouter();
  const isSignUp = activeTab === 'signup';

  const guestSignIn = async () => {
    if (signingIn.current) return;
    signingIn.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await signIn('credentials', {
        email: 'guest@undone.com',
        redirect: false,
        redirectTo: safeReturnTo(returnTo),
      });
      if (!result?.ok || result.error) {
        setError(
          result?.code === 'unavailable'
            ? 'Sign-in is unavailable right now: our account service is not responding. Please try again in a few minutes.'
            : 'Guest sign-in could not create a saved account. Try again or use GitHub or Slack.',
        );
        setPending(false);
        signingIn.current = false;
        return;
      }
      router.replace(safeReturnTo(returnTo));
    } catch {
      setError('Sign-in is unavailable. Please retry.');
      setPending(false);
      signingIn.current = false;
    }
  };

  const handleCredentialsSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signingIn.current || !identifier.trim() || !password) return;
    signingIn.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await signIn('credentials', {
        email: identifier.trim(),
        password,
        redirect: false,
        redirectTo: safeReturnTo(returnTo),
      });
      if (!result?.ok || result.error) {
        setError(
          result?.code === 'too_many'
            ? 'Too many tries. Wait 15 minutes, then try again.'
            : 'Invalid email/username or password. Please check your credentials and try again.',
        );
        setPending(false);
        signingIn.current = false;
        return;
      }
      router.replace(safeReturnTo(returnTo));
    } catch {
      setError('Sign-in is unavailable. Please retry.');
      setPending(false);
      signingIn.current = false;
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signingIn.current) return;

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('A valid email address is required.');
      return;
    }

    if (!signUpPassword || signUpPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    signingIn.current = true;
    setPending(true);
    setError(null);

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
        setError(data?.error || 'Failed to create account. Please check your information and try again.');
        setPending(false);
        signingIn.current = false;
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
        setError('Account created! Please log in with your password.');
        setPending(false);
        signingIn.current = false;
        return;
      }

      router.replace(safeReturnTo(returnTo));
    } catch {
      setError('Registration failed due to a network error. Please try again.');
      setPending(false);
      signingIn.current = false;
    }
  };

  const switchTab = () => {
    setActiveTab(isSignUp ? 'login' : 'signup');
    setError(null);
  };

  return (
    <aside className={styles.form}>
      <h1 className={styles.title}>{isSignUp ? 'Create your account' : 'Welcome back'}</h1>

      <section className={styles.oauth}>
        <AuthProviders returnTo={safeReturnTo(returnTo)} disabled={pending} />
      </section>

      <section className={styles.divider}>
        <AuthDivider />
      </section>

      {isSignUp ? (
        <form onSubmit={handleSignUp} className={styles.fields}>
          <AuthInput
            label="Email"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={pending}
          />
          <AuthInput
            label="Password"
            type="password"
            name="new-password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={signUpPassword}
            onChange={(e) => setSignUpPassword(e.target.value)}
            disabled={pending}
          />
          <AuthButton
            disabled={pending || !email.trim() || !signUpPassword || signUpPassword.length < 8}
            loading={pending}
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
            placeholder="Email or username"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            disabled={pending}
          />
          <AuthInput
            label="Password"
            type="password"
            name="password"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={pending}
          />
          <AuthButton disabled={pending || !identifier.trim() || !password} loading={pending}>
            Log in <ArrowRight size={18} aria-hidden="true" />
          </AuthButton>
        </form>
      )}

      {guests && (
        <button type="button" className={styles.guest} disabled={pending} onClick={guestSignIn}>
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
        <button type="button" className={styles.footerLink} onClick={switchTab}>
          {isSignUp ? 'Log in' : 'Create an account'}
        </button>
      </p>

      <section className={styles.legal}>
        <AuthLegal />
      </section>
    </aside>
  );
}
