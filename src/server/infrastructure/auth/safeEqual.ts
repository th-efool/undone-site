import { createHash, timingSafeEqual } from 'node:crypto';

/** Constant-time string comparison using SHA-256 digests so length and prefix timing never leak. */
export function safeSecretEqual(provided: string | null | undefined, expected: string | null | undefined): boolean {
  if (!provided || !expected || typeof provided !== 'string' || typeof expected !== 'string') {
    return false;
  }
  const digestA = createHash('sha256').update(provided).digest();
  const digestB = createHash('sha256').update(expected).digest();
  return timingSafeEqual(digestA, digestB);
}
