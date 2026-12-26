/**
 * This app serves more than one public hostname. Auth.js v5 otherwise replaces
 * incoming request URLs with AUTH_URL/NEXTAUTH_URL, moving callbacks and secure
 * cookies to a legacy hostname. Use the deployment's trusted request headers.
 * Run once at initialization, never mutate origins for individual requests.
 */
export function configureRequestOriginAuth(env: Record<string, string | undefined> = process.env) {
  delete env.AUTH_URL;
  delete env.NEXTAUTH_URL;
}

/** Signs every session. A server without one refuses to run: with the key written here, anybody could sign in as anybody. `next build` only loads the code. */
export function authSecret(env: Record<string, string | undefined> = process.env): string {
  const secret = env.AUTH_SECRET || env.NEXTAUTH_SECRET;
  if (secret) return secret;
  if (env.NODE_ENV === 'production' && env.NEXT_PHASE !== 'phase-production-build') throw new Error('AUTH_SECRET is missing');
  return 'sidequest-hq-dev-secret-key-32-chars-minimum-12345';
}
