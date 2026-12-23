import type { Company, Look, Outfit } from './look';

export interface Person {
  id: string;
  name: string;
  username: string | null;
  image: string | null;
}
export interface Neighbour extends Person {
  streak: number;
  longestStreak: number;
  /** Today's goal is reached. */
  done: boolean;
  /** Learning at this moment. What they learn is theirs: it is never sent. */
  now: { since: string } | null;
  /** The open room they are in, when anybody may walk in. */
  studyRoom: { id: string; title: string } | null;
  pieces: number;
  goal: number;
  /** From 0 to 1. */
  share: number;
  /** Whole days since the last one that counted; null when there never was one. */
  away: number | null;
  /** Oldest first, today last. */
  week: ('done' | 'kept' | 'off')[];
  /** What they managed lately, newest first. */
  lately: { text: string; at: string }[];
  /** How they stand in today's photo. */
  look: Look;
  /** When they got in. */
  doneAt: string | null;
  /** A friend sent flowers today. */
  flowers: boolean;
}
/** What bringing a streak back takes in gems, sent only to somebody who has enough of them. */
export interface GemOffer {
  price: number;
  saved: number;
}
export interface Friend extends Neighbour {
  /** Had my nudge today. */
  nudged: boolean;
  /** Had my cheer today. */
  cheered: boolean;
  /** What today looks like for them, in a few words. */
  today: string;
  /** What a nudge would say, in the order they are offered. Empty when their day is done or they had one. */
  lines: string[];
  finished: number;
  /** In today's photo, in colour or in pencil. Friends who have been quiet for long are not. */
  inFrame: boolean;
  /** What they answered to my nudge today, instead of coming. */
  excuse: string | null;
  /** I left something for them today. */
  left: boolean;
  /** I tried a true-or-nonsense on them today. */
  teased: boolean;
  /** Their streak just broke. */
  lost: { streak: number; gems: GemOffer | null } | null;
}
export interface Me extends Neighbour {
  restores: number;
  extra: number;
  lost: { streak: number; piecesLeft: number; covered: boolean; gems: GemOffer | null } | null;
  code: string;
  /** What I picked myself; `look` can differ for a day when a friend chose. */
  own: Look;
  /** Whether I ever picked anything. */
  dressed: boolean;
  /** The friend who chose what I wear today. */
  pickedBy: Person | null;
  /** Outfits, company and places that are mine. */
  owned: string[];
  /** Signed in with the shared guest account. */
  guest: boolean;
}
export interface PledgeSide {
  person: Person;
  done: number;
  target: number;
  todayDone: boolean;
}
export interface PledgeCard {
  id: string;
  kind: 'TIME' | 'COHORT';
  title: string;
  status: 'PROPOSED' | 'ACTIVE';
  /** I asked, and the other one has not answered yet. */
  mine: boolean;
  days: number;
  daysLeft: number;
  me: PledgeSide;
  friend: PledgeSide;
}
/** Something a friend left for me. What it is stays unsent until it opens. */
export interface Left {
  id: string;
  person: Person;
  /** My day is done, or it has waited long enough. */
  ready: boolean;
  opened: { item: Company | null; text: string } | null;
}
/** True or nonsense? */
export interface Claim {
  id: string;
  person: Person;
  text: string;
  result: { right: boolean; truth: boolean; why: string } | null;
}
/** The photo of a day that is over. */
export interface Print {
  day: string;
  place: Look['place'];
  people: { id: string; name: string; look: Look }[];
  /** Everybody made it. */
  all: boolean;
}
export type MomentKind = 'STREAK' | 'BIG_DAY' | 'WON_BACK' | 'FINISHED' | 'PLEDGE';
/** Something somebody pulled off. */
export interface Feat {
  id: string;
  person: Person;
  mine: boolean;
  /** Shown large, when there is a number worth showing. */
  number: number | null;
  text: string;
  at: string;
}
export interface Note {
  id: string;
  type: string;
  title: string;
  body: string;
  person: Person | null;
  /** Where the note leads, when it is about something. */
  href: string | null;
  at: string;
}
export interface BodyDoubling {
  me: Me;
  friends: Friend[];
  /** `guest`: the shared account asks, so everybody using it would see this person's days. */
  requests: { id: string; person: Person; incoming: boolean; guest: boolean }[];
  pledges: PledgeCard[];
  /** The latest one of everybody, newest first. */
  feats: Feat[];
  notes: Note[];
  left: Left[];
  claims: Claim[];
  /** Promises we both kept: I may now pick what the other one wears. */
  treats: { pledgeId: string; person: Person }[];
  album: Print[];
  /** Cohorts of mine that a friend could finish with me. */
  cohorts: { id: string; title: string; open: boolean; members: string[] }[];
}

/** Somebody learning next to me, seen from the corner of the player. */
export interface Companion {
  person: Person;
  /** Null when they have stopped. */
  since: string | null;
}
export interface Sitting {
  me: Person;
  since: string;
  companions: Companion[];
}

/** What a finished piece did to the day; the player says it out loud. */
export interface DayStep {
  justDone: boolean;
  streak: number;
  left: number;
  message: string | null;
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
  | { action: 'read' }
  | { action: 'dress'; look: Look }
  | { action: 'treat'; pledgeId: string; outfit: Outfit }
  | { action: 'leave'; userId: string; item: Company | null; text: string }
  | { action: 'open'; parcelId: string }
  | { action: 'tease'; userId: string; claim: number }
  | { action: 'guess'; parcelId: string; truth: boolean }
  | { action: 'excuse'; userId: string; excuse: number };
