import { addDays } from './rules';

/** More than these nobody can keep an eye on. */
export const MAX_PARTNERS = 12;
/** After so many quiet days a friend counts as missing, and any friend may say hello, not only a partner. */
export const MISSING_DAYS = 5;
/** Somebody who left for good is left alone. */
export const GONE_DAYS = 90;
/** One hello a week from a friend who is no partner. */
export const HELLO_EVERY = 7;
/** Asked again after a no, a partner request is not announced for this long. */
export const QUIET_NO_DAYS = 30;

export interface PartnerRow { partnerById: string | null; partnerAt: Date | null; partnerNoId: string | null }
/** `asked`: I wait for their yes, and a no looks the same. `asking`: they wait for mine. */
export type PartnerState = 'partner' | 'asked' | 'asking' | 'none';
export function partnerState({ partnerById, partnerAt, partnerNoId }: PartnerRow, userId: string): PartnerState {
  if (partnerAt) return 'partner';
  if (!partnerById) return 'none';
  if (partnerById === userId) return 'asked';
  return partnerNoId === userId ? 'none' : 'asking';
}

export const isMissing = (away: number | null): away is number => away !== null && away >= MISSING_DAYS && away <= GONE_DAYS;

export const helloSince = (today: string) => addDays(today, -HELLO_EVERY);
