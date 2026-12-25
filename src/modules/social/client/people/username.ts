import { LIMITS, USERNAME } from '@/src/modules/social/shared/people';

/** What is wrong with it before anybody is asked whether it is free. */
export function usernameProblem(name: string): string | null {
  if (/[^a-z0-9_]/.test(name)) return 'Only letters, numbers and _';
  if (name.length < LIMITS.username.min) return `At least ${LIMITS.username.min} letters or numbers`;
  return USERNAME.test(name) ? null : 'It starts and ends with a letter or a number';
}
