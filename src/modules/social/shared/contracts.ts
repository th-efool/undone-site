import type { Company, Look } from './look';
import type { PromptKind } from './partners';

export interface Person {
  id: string;
  name: string;
  username: string | null;
  image: string | null;
}
/** What bringing a streak back takes in gems, sent only to somebody who has enough of them. */
export interface GemOffer {
  price: number;
  saved: number;
}
/** What a finished piece did to the day; the player says it out loud. */
export interface DayStep {
  justDone: boolean;
  streak: number;
  left: number;
  message: string | null;
}

/** What a finished piece brought to an end for the first time: a season, the whole cohort, or both. */
export interface Ended {
  seasonId?: string;
  cohort?: boolean;
}

export const PLEDGE_TIMES = [
  { minutes: 15, target: 5, days: 7, label: '15 minutes a day, this week' },
  { minutes: 30, target: 5, days: 7, label: '30 minutes a day, this week' },
  { minutes: 15, target: 22, days: 30, label: '15 minutes a day, for a month' },
] as const;

export type SocialAction =
  | { action: 'befriend'; username?: string; userId?: string; code?: string }
  | { action: 'answer'; friendshipId: string; accept: boolean }
  | { action: 'unfriend'; userId: string }
  | { action: 'nudge'; userId: string; line: string }
  | { action: 'cheer'; userId: string }
  | { action: 'invite'; userId: string; cohortId: string }
  | { action: 'pledge'; userId: string; time?: number; cohortId?: string }
  | { action: 'answer-pledge'; pledgeId: string; accept: boolean }
  | { action: 'rescue'; userId?: string }
  | { action: 'goal'; goal: number }
  /** News the page has said out loud. */
  | { action: 'read'; ids: string[] }
  | { action: 'look'; look: Look }
  /** Asks a friend to be my partner, or says yes; `false` takes it back, says no or ends it. */
  | { action: 'partner'; userId: string; on: boolean }
  /** What stands on our bracelet. */
  | { action: 'word'; userId: string; word: string }
  /** A popup of /social was shown; `did`: they took it up. */
  | { action: 'prompted'; prompt: PromptKind; did: boolean }
  | { action: 'leave'; userId: string; item: Company | null; text: string }
  | { action: 'open'; parcelId: string }
  | { action: 'tease'; userId: string; claim: number }
  | { action: 'guess'; parcelId: string; truth: boolean }
  | { action: 'excuse'; userId: string; excuse: number };
