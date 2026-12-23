import { Metadata } from 'next';
import { Auth } from '@/src/modules/auth-user/client/auth';
import { authReturnTo } from '@/src/modules/auth-user/shared/auth/returnTo';
import { headers } from 'next/headers';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { getCreationOwner } from '@/src/server/infrastructure/auth/getCreationOwner';
import { signInErrorMessage } from '@/src/modules/auth-user/shared/auth/signInError';
import { SHARE_IMAGE } from '@/src/shared/lib/shareImage';

export const metadata: Metadata = {
  title: 'Sign In',
  description: 'Sign in or create an account to start tracking and completing your learning journey.',
  openGraph: {
    title: 'Undone > Sign In',
    description: 'Sign in or create an account to start tracking and completing your learning journey.',
    url: '/auth',
    type: 'website',
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    images: [SHARE_IMAGE],
    title: 'Undone > Sign In',
    description: 'Sign in or create an account to start tracking and completing your learning journey.',
  }
};

export default async function AuthPage({ searchParams }: { searchParams: Promise<{ returnTo?: string; callbackUrl?: string; error?: string }> }) {
  const params = await searchParams;
  const requestHeaders = await headers();
  const host = requestHeaders.get('x-forwarded-host') ?? requestHeaders.get('host');
  const isLocalHost = Boolean(host && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host));
  const protocol = requestHeaders.get('x-forwarded-proto') ?? (isLocalHost ? 'http' : 'https');
  const returnTo = authReturnTo(params.returnTo, params.callbackUrl, `${protocol}://${host}`);
  const user = await getUser();
  const allowAuthenticatedRedirect = !user || !returnTo.startsWith('/quest/') || Boolean(await getCreationOwner());
  return (
    <main>
      <Auth returnTo={returnTo} allowAuthenticatedRedirect={allowAuthenticatedRedirect} signInError={signInErrorMessage(params.error)} />
    </main>
  );
}
