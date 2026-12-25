import type { Person } from '@/src/modules/social/shared/contracts';

/** A cohort event is a study room with a time. Its doors open this long before it starts. */
export const DOORS_MS = 10 * 60_000;
export const doorsAt = (startsAt: Date) => new Date(startsAt.getTime() - DOORS_MS);

export const EVENT = {
  minutes: [25, 50, 90] as const,
  title: 80,
  daysAhead: 30,
  /** Upcoming ones per person and cohort. */
  each: 2,
  faces: 5,
  /** Two by the same person may not start closer together than this. */
  apartMs: 10 * 60_000,
} as const;

export interface CohortEvent {
  id: string;
  /** What the host wrote; null when they wrote nothing. */
  title: string | null;
  host: Person;
  startsAt: string;
  endsAt: string;
  /** Between start and end. The faces are then the people in the room, before that whoever will come. */
  live: boolean;
  going: { count: number; faces: Person[] };
  iAmGoing: boolean;
  /** I planned it. */
  mine: boolean;
  /** I planned it or run the cohort. */
  mayRemove: boolean;
  /** The room. */
  path: string;
}
/** GET /api/cohort/<id>/events. `guest`: the shared account, which can only look. */
export interface CohortEvents { events: CohortEvent[]; guest: boolean }
/** POST there; answers with the new `CohortEvent`. */
export interface NewEvent { startsAt: string; minutes: (typeof EVENT.minutes)[number]; title?: string }

/** One line on Home. */
export interface EventLine { id: string; title: string; startsAt: string; path: string }

export const eventName = ({ title, host }: { title: string | null; host: { name: string } }) => title ?? `Study with ${host.name}`;
