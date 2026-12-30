import type { Person } from './contracts';
import type { PartnerState } from './partners';
import type { Bracelet } from './bracelet';
import type { Rank } from './grades';
import type { Look } from './look';

/** How I stand to somebody. Two people who follow each other are friends. */
export type Tie =
  | 'me'
  | 'none'
  /** I asked, they have not said yes. */
  | 'asked'
  | 'following'
  /** They follow me, I do not follow them. */
  | 'follower'
  | 'friends'
  /** I blocked them. Being blocked by them looks like the person does not exist. */
  | 'blocked';

/** Parts of a profile people can keep to themselves. */
export const PARTS = ['about', 'days', 'badges', 'people', 'here'] as const;
export type Part = (typeof PARTS)[number];
export const AUDIENCES = ['everyone', 'followers', 'friends', 'me'] as const;
export type Audience = (typeof AUDIENCES)[number];
export type Privacy = Record<Part, Audience>;

/** A stranger sees a face, a name, a line about them and who you both know. */
export const DEFAULT_PRIVACY: Privacy = { about: 'everyone', days: 'followers', badges: 'everyone', people: 'followers', here: 'friends' };
export const PART_LABELS: Record<Part, { title: string; line: string }> = {
  about: { title: 'Ask me about', line: 'The three things you like talking about' },
  days: { title: 'My last four weeks', line: 'The days you did, and your streak. Without friends you can have no partners. “Friends” or “Only me” also keeps your learning time out of a cohort’s Hall of Fame' },
  badges: { title: 'Badges and grade', line: 'What you have collected, and how far you are' },
  people: { title: 'Followers and following', line: 'The lists, not the numbers. “Only me” also hides the friends you share with somebody' },
  here: { title: 'When I’m here', line: 'The green dot and “last here”' },
};
export const AUDIENCE_LABELS: Record<Audience, string> = { everyone: 'Everyone', followers: 'People who follow me', friends: 'Friends', me: 'Only me' };

export function readPrivacy(saved: unknown): Privacy {
  const value = saved && typeof saved === 'object' ? (saved as Record<string, unknown>) : {};
  return Object.fromEntries(PARTS.map((part) => [part, AUDIENCES.includes(value[part] as Audience) ? value[part] : DEFAULT_PRIVACY[part]])) as Privacy;
}
/** Kept next to the parts. Friends, and whoever types the exact username, always find somebody. */
export const readFindable = (saved: unknown) => (saved as { findable?: unknown } | null)?.findable !== false;
/** Whether somebody with this tie to the owner may see a part. `asked` counts as a stranger. */
export function maySee(tie: Tie, audience: Audience): boolean {
  if (tie === 'me') return true;
  if (tie === 'blocked') return false;
  if (audience === 'everyone') return true;
  if (audience === 'followers') return tie === 'following' || tie === 'friends';
  return audience === 'friends' && tie === 'friends';
}

export const LIMITS = { name: 60, username: { min: 3, max: 30 }, bio: 160, askMe: 3, askMeLength: 60, pinned: 3, photoBytes: 5_000_000 } as const;
export const USERNAME = /^[a-z0-9](?:[a-z0-9_]{1,28})[a-z0-9]$/;

/** Somebody in a list. */
export interface PersonRow {
  person: Person & { fullName: string };
  tie: Tie;
  /** They follow me too. */
  followsMe: boolean;
  /** Why this person: "Maya and 2 more know them", "In Night owls with you". */
  why: string | null;
}
export interface EarnedBadge {
  key: string;
  tier: number;
  earnedAt: string;
  /** Not shown to its owner yet. */
  fresh: boolean;
}
export type DayMark = 'in' | 'kept' | 'out' | 'ahead';
export interface PersonProfile {
  person: Person & { fullName: string };
  bio: string | null;
  look: Look;
  /** Null when it is theirs to keep, with the badges. */
  rank: Rank | null;
  tie: Tie;
  followsMe: boolean;
  /** They asked to follow me and wait for an answer. */
  asksMe: boolean;
  /** Whether my first message lands in their chats, or as a question they answer first. */
  message: 'open' | 'ask' | 'none';
  /** Anyone may follow them without asking. */
  open: boolean;
  counts: { followers: number; following: number; friends: number };
  /** People we both know, up to three, and how many in all. */
  mutual: { people: Person[]; total: number };
  /** Null when it is theirs to keep, or when there is nothing (`hidden` tells which). */
  here: { now: boolean; last: string | null } | null;
  /** Only on my own page. */
  xp: number | null;
  askMe: string[] | null;
  /** Four weeks, oldest first, always starting on a Monday: 28 marks. */
  days: { marks: { day: string; mark: DayMark }[]; streak: number; longest: number } | null;
  /** Pinned first, then newest. */
  badges: {
    got: EarnedBadge[];
    pinned: string[];
    /** How far each one is ("18 of 30 days", see `shared/badges.ts`). Only on my own page. */
    counts: Record<string, number> | null;
  } | null;
  /** What we have done together. Null for myself and for whoever is not my friend. */
  us: { days: number; evenings: number; promises: number; since: string; partner: PartnerState; /** Null when they keep their days to themselves. */ bracelet: Bracelet | null } | null;
  hidden: Part[];
}
/** GET /api/people/card/[id]: what rests on a name or a face anywhere. */
export type PersonCard = Pick<PersonProfile, 'person' | 'bio' | 'look' | 'rank' | 'tie' | 'followsMe' | 'asksMe' | 'message' | 'open' | 'mutual' | 'here'>;
/** GET /api/social/me: my own account card. */
export interface MyCard {
  person: Person & { fullName: string };
  look: Look;
  streak: number;
  today: { pieces: number; minutes: number; left: number; done: boolean };
  /** Seven days, today last. `kept`: missed, but covered by a restore. */
  week: { day: string; state: 'done' | 'kept' | 'off' }[];
  /** Runs a cohort, alone or with others. */
  runs?: boolean;
}
/** GET /api/people/[username]/list?kind=&cursor= */
export const LISTS = ['followers', 'following', 'friends'] as const;
export type ListKind = (typeof LISTS)[number];
export interface PeopleList {
  people: PersonRow[];
  /** Pass as `cursor` for the next ones; null at the end. */
  next: string | null;
}
/** GET /api/people/[username]?as= shows my own page through somebody else's eyes: the tie they would have. */
export const SEEN_AS = { everyone: 'none', followers: 'following', friends: 'friends' } as const satisfies Partial<Record<Audience, Tie>>;
export type SeenAs = keyof typeof SEEN_AS;
export interface MyProfileSettings {
  open: boolean;
  /** Shows up when people search a name, and as somebody they might know. */
  findable: boolean;
  privacy: Privacy;
  askMe: string[];
  pinned: string[];
  /** `/friend/<code>`: whoever opens it asks to be friends. Empty for the shared guest account. */
  friendCode: string;
}

/** PATCH /api/people/me takes any part of it and answers with `MyProfileSettings`. */
export interface MyProfilePatch {
  name?: string;
  bio?: string;
  username?: string;
  open?: boolean;
  findable?: boolean;
  privacy?: Partial<Privacy>;
  askMe?: string[];
  pinned?: string[];
  /** Ends the old friend link and makes another. */
  newLink?: true;
}

/** POST /api/people/act. Every answer is the new state of that person: `{ tie, followsMe, asksMe }`. */
export type PeopleAction =
  | { action: 'follow'; userId: string }
  /** Also takes back a request. */
  | { action: 'unfollow'; userId: string }
  /** Yes: let them follow. `back`: and follow them too, which makes us friends. */
  | { action: 'accept'; userId: string; back: boolean }
  /** Quiet: they are never told. */
  | { action: 'decline'; userId: string }
  /** Ends it both ways: they stop following me and I stop following them. */
  | { action: 'remove-follower'; userId: string }
  | { action: 'block'; userId: string }
  | { action: 'unblock'; userId: string }
  | { action: 'report'; userId: string; reason: ReportReason; details?: string; block?: boolean }
  | { action: 'badges-seen' };
export const REPORT_REASONS = { spam: 'Spam or a fake account', mean: 'Being mean to me', unsafe: 'Something unsafe', other: 'Something else' } as const;
export type ReportReason = keyof typeof REPORT_REASONS;

export interface PeoplePage {
  /** People who want to follow me. */
  asking: PersonRow[];
  /** At most five, each with a reason. */
  suggested: PersonRow[];
  friends: PersonRow[];
  me: { username: string | null; friendCode: string; guest: boolean };
}
