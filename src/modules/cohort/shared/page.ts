import type { CohortStanding } from './standing';

export interface PageLesson { id: string; title: string; minutes: number | null; /** Its first piece; null when there is nothing to play yet. */ first: string | null }
export interface PageSeason { id: string; number: number; title: string; lessons: PageLesson[] }

/** Everything the cohort page shows that is the same for everybody. */
export interface CohortPage {
  id: string;
  title: string;
  subtitle: string | null;
  /** The longer description, when it says more than the subtitle. */
  about: string | null;
  outcomes: string[];
  requirements: string[];
  by: { name: string; username: string | null } | null;
  /** What the creator or their videos brought, best first. Empty: only the painted one. */
  pictures: string[];
  painted: string;
  seasons: PageSeason[];
  learners: number;
}

/** What only this viewer sees. */
export interface CohortViewer {
  enrolled: boolean;
  role?: string;
  isCreator: boolean;
  /** Members only, all of it. */
  inside?: {
    guest: boolean;
    paused: boolean;
    chat: boolean;
    standing: CohortStanding;
    /** Coming or live. */
    events: number;
    notes: number;
  };
}

export const lengthOf = (minutes: number) => {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${minutes / 60} h`;
};
export const plural = (count: number, word: string) => `${count.toLocaleString('en')} ${word}${count === 1 ? '' : 's'}`;
export const listOf = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

export const playPath = (cohortId: string, piece?: string | null) =>
  `/play?cohort=${encodeURIComponent(cohortId)}${piece ? `&chunk=${encodeURIComponent(piece)}` : ''}`;
