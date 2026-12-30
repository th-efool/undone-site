import type { Place as Scene } from '@/src/modules/messaging/shared/chat';
import type { BeadKind, Bracelet } from './bracelet';
import type { Rank } from './grades';
import type { Memory } from './moments/memory';
import type { GemOffer, Person } from './contracts';
import type { Company, Look, Wear } from './look';
import type { PartnerState } from './partners';

/**
 * Something between friends, shown as a message of kind CARD in their chat. This is exactly what lies in `Message.data`, and everybody
 * in the chat can read it: nothing goes in that somebody should not know yet (what a present is, whether a claim is true).
 */
export type SocialCard =
  /** `answer`: their excuse. `came`: they got in after it. */
  | { card: 'nudge'; id: string; line: string; answer: string | null; came: boolean }
  | { card: 'cheer'; id: string; line: string }
  /** `item` and `text` stay null until it was opened; `ready` once their day is done. */
  | { card: 'present'; id: string; ready: boolean; opened: boolean; item: Company | null; text: string | null }
  | { card: 'claim'; id: string; text: string; result: { right: boolean; truth: boolean; why: string } | null }
  | { card: 'promise'; id: string; title: string; status: 'PROPOSED' | 'ACTIVE' | 'KEPT' | 'ENDED'; days: number; endsAt: string | null; sides: { userId: string; done: number; target: number }[] }
  /** A finished bracelet: its beads in order, and which one it is of these two. */
  | { card: 'bracelet'; id: string; count: number; word: string; beads: BeadKind[] }
  /** From when friends dressed each other. No longer sent. */
  | { card: 'outfit'; id: string; outfit: string }
  | { card: 'together'; id: string; minutes: number; place: Scene; startedAt: string; endsAt: string; over: boolean; seats: Seat[] }
  /** Planned in a cohort: a study room with a time. Who comes is asked separately (`studyroom/shared/events`). `off`: called off. */
  | { card: 'event'; id: string; cohortId: string; title: string | null; host: string; startsAt: string; endsAt: string; off: boolean };

export interface Seat {
  userId: string;
  name: string;
  /** As it was saved then: read it with `readLook`. */
  look: unknown;
  doing: string | null;
  /** Stood up or fell silent before the end, without saying how it went. */
  left: boolean;
  went: 'DONE' | 'NEARLY' | 'NOT' | null;
}
export const WENT = { DONE: 'Done', NEARLY: 'Nearly', NOT: 'Not today' } as const;
/** How today goes in a group, or for two friends. People who keep their days to themselves are only counted. */
export interface GroupToday {
  chatId: string;
  title: string;
  people: { id: string; name: string; look: Look; in: boolean }[];
  /** Members who are not shown. */
  others: number;
  in: number;
  total: number;
}
/** Something that happened and that nothing on the page shows: said once, then read (`{ action: 'read' }`). */
export interface News { id: string; title: string; body: string; href: string | null }
/** GET /api/social/today: the front of /social. `/api/social/today/<chatId>` answers with the `GroupToday` of one chat. */
export interface Today {
  /** On the stage: me first, then my partners, the oldest first. */
  people: TodayPerson[];
  /** Every other friend: whoever asks me first, then whoever is studying now, then whoever shares most days with me. */
  friends: TodayFriend[];
  news?: News[];
  groups: GroupToday[];
  /** Between me and friends, for what the page brings up by itself (`moments/`): presents that open now, promises, and who poked or cheered me lately. */
  presents: { id: string; from: Named }[];
  promises: { id: string; with: Named; /** A time, never a course. */ title: string; state: 'asked' | 'active' | 'kept'; toGo: number; daysLeft: number; mineToday: boolean }[];
  toMe: { id: string; from: Named; kind: 'NUDGE' | 'CHEER'; line: string; answered: boolean; at: string }[];
  /** Badges I have not seen yet. */
  badges: { key: string; tier: number }[];
  me: {
    id: string; streak: number; longest: number; goal: number; /** Minutes until today counts. */ minutes: number; done: boolean; guest: boolean; code: string;
    /** Oldest day first, today last. */
    week: ('done' | 'kept' | 'off')[];
    /** I picked my creature myself. */
    dressed: boolean;
    /** Missed days that are covered, and what I did towards the next one. */
    restores: number; extra: number;
    /** Only I see the number. */
    xp: number;
    /** What my creature may wear. */
    wears: Wear[];
    /** What this page brought up already, as other devices know it. */
    memory: Memory;
    lost: { streak: number; piecesLeft: number; covered: boolean; gems: GemOffer | null } | null;
  };
}
type Named = Pick<Person, 'id' | 'name'>;
interface Around extends Person {
  look: Look;
  /** How far they are. Null when that is theirs to keep. */
  rank: Rank | null;
  in: boolean;
  /** The study room they sit in, when it is one I may see. */
  room: { slug: string; title: string } | null;
  /** Days since they were last here; null when that was lately, or is theirs to keep. */
  away: number | null;
  nudged: boolean;
  cheered: boolean;
  /** What a nudge would say, in the order they are offered. Empty: I cannot nudge them now. */
  lines: string[];
}
export interface TodayPerson extends Around {
  streak: number;
  inAt: string | null;
  here: boolean;
  /** "done at 08:01", "not done yet", their excuse, "studying in The Library". */
  line: string;
  excuse: string | null;
  /** Null for me. */
  bracelet: Bracelet | null;
}
export interface TodayFriend extends Around {
  state: Exclude<PartnerState, 'partner'>;
  /** They keep their days to themselves, so they can be no partner. */
  private: boolean;
  /** Days we both did already. */
  shared: number;
}
/** GET /api/social/feed?before=: what friends pulled off, one line per person and day. */
export interface FeedItem { id: string; person: Person; look: Look; at: string; words: string[]; /** The same, for whoever has to choose from it. */ what: { kind: string; n?: number }[]; cheer: 'yes' | 'sent' | 'no' }
export interface Feed { items: FeedItem[]; next: string | null }
