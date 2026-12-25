import type { Place as Scene } from '@/src/modules/messaging/shared/chat';
import type { GemOffer } from './contracts';
import type { Company, Look, Outfit, Place } from './look';

/**
 * Something between friends, shown as a message of kind CARD in their chat. This is exactly what lies in `Message.data`, and everybody
 * in the chat can read it: nothing goes in that somebody should not know yet (what a present is, whether a claim is true).
 */
export type SocialCard =
  /** `answer`: their excuse. `came`: they got in after it. */
  | { card: 'nudge'; id: string; line: string; answer: string | null; came: boolean }
  | { card: 'cheer'; id: string; line: string }
  /** `item` and `text` stay null until it was opened; `ready` once they are in today's photo. */
  | { card: 'present'; id: string; ready: boolean; opened: boolean; item: Company | null; text: string | null }
  | { card: 'claim'; id: string; text: string; result: { right: boolean; truth: boolean; why: string } | null }
  | { card: 'promise'; id: string; title: string; status: 'PROPOSED' | 'ACTIVE' | 'KEPT' | 'ENDED'; days: number; endsAt: string | null; sides: { userId: string; done: number; target: number }[]; /** Who may still dress the other one. */ treats: string[] }
  | { card: 'outfit'; id: string; outfit: Outfit }
  | { card: 'together'; id: string; minutes: number; place: Scene; startedAt: string; endsAt: string; over: boolean; seats: Seat[] }
  /** Planned in a cohort: a study room with a time. Who comes is asked separately (`studyroom/shared/events`). `off`: called off. */
  | { card: 'event'; id: string; cohortId: string; title: string | null; host: string; startsAt: string; endsAt: string; off: boolean };

export interface Seat {
  userId: string;
  name: string;
  look: Look;
  doing: string | null;
  /** Stood up or fell silent before the end, without saying how it went. */
  left: boolean;
  went: 'DONE' | 'NEARLY' | 'NOT' | null;
}
export const WENT = { DONE: 'Done', NEARLY: 'Nearly', NOT: 'Not today' } as const;
export const TOGETHER = {
  minutes: [15, 25, 50] as const,
  doing: 80,
  seats: 8,
  /** Being there this long, up to the end or until "I'm done", gets you into the day's photo. */
  counts: 10,
  /** No sign of life for this long and somebody has left. */
  goneMs: 4 * 60_000,
} as const;

/** One clock that runs now, or one of mine that ended in the last three hours and still wants an answer. */
export interface Running {
  id: string;
  hostId: string;
  /** The chat it belongs to; null while it is open to all my friends. */
  chatId: string | null;
  minutes: number;
  place: Scene;
  startedAt: string;
  endsAt: string;
  seats: Seat[];
  /** I sit at it. */
  mine: boolean;
}
/** Today's photo of a group, or of two friends. People who keep their days to themselves are only counted. */
export interface GroupToday {
  chatId: string;
  title: string;
  place: Place;
  people: { id: string; name: string; look: Look; in: boolean }[];
  /** Members who are not shown. */
  others: number;
  in: number;
  total: number;
}
/** GET /api/social/today: the front of /social. `/api/social/today/<chatId>` answers with the `GroupToday` of one chat. */
export interface Today {
  /** Everybody in the frame, me included, in the order they stand. */
  people: TodayPerson[];
  /** Friends who have been quiet for long. */
  outside: TodayPerson[];
  place: Place;
  running: Running[];
  groups: GroupToday[];
  /** The newest of "you two" prints and the days that are over. */
  prints: { id: string; day: string; title: string; line: string; place: Place; people: { id: string; name: string; look: Look }[]; all: boolean }[];
  me: {
    id: string; streak: number; longest: number; goal: number; left: number; done: boolean; guest: boolean; code: string;
    /** Oldest day first, today last. */
    week: ('done' | 'kept' | 'off')[];
    /** What I picked myself; my look can differ for a day when a friend chose. */
    own: Look; dressed: boolean; owned: string[];
    /** The friend who chose what I wear today. */
    pickedBy: string | null;
    /** Missed days that are covered, and what I did towards the next one. */
    restores: number; extra: number;
    lost: { streak: number; piecesLeft: number; covered: boolean; gems: GemOffer | null } | null;
  };
}
export interface TodayPerson {
  id: string;
  name: string;
  username: string | null;
  image: string | null;
  look: Look;
  streak: number;
  in: boolean;
  inAt: string | null;
  here: boolean;
  /** "in at 8:01", "not yet", their excuse, "12 of 25 minutes". */
  line: string;
  excuse: string | null;
  nudged: boolean;
  cheered: boolean;
  /** What a nudge would say, in the order they are offered. */
  lines: string[];
  runningId: string | null;
}
/**
 * POST /api/social/together answers `{ running: Running | null }`: the clock as it is now, with my own `went` once I said it; null after leaving.
 * GET answers the same: the clock I sit at, otherwise my newest one that ended in the last three hours and that I have not answered.
 * The shared guest account cannot start or join one (403).
 */
export type TogetherAction =
  /** With one friend, with a group, or with whoever of my friends comes. */
  | { action: 'start'; minutes: number; doing?: string; place?: Scene; userId?: string; chatId?: string }
  | { action: 'join'; id: string; doing?: string }
  | { action: 'say'; id: string; doing: string }
  /** I am done before it rings, or how it went once it has. */
  | { action: 'finish'; id: string; went: 'DONE' | 'NEARLY' | 'NOT' }
  | { action: 'leave'; id: string }
  /** Sign of life, about once a minute; answers with the clock. */
  | { action: 'here'; id: string };
