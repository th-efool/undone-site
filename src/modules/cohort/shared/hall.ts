/** What people are champions of. */
export const FIELDS = ['explorers', 'sages', 'guides', 'consistency'] as const;
export type Field = (typeof FIELDS)[number];

export interface HallPerson { id: string; name: string; username: string | null; image: string | null }
/** Best first, three at most. `count` is minutes for explorers, else saves of their notes, likes on their answers, or the days of their streak. */
export interface Champions { field: Field; people: { person: HallPerson; count: number }[] }

export interface Hall {
  /** `YYYY-MM`: this month, or the one before while nobody leads this one yet. Null: nobody leads anything. */
  month: { of: string; now: boolean; champions: Champions[] } | null;
  ever: Champions[];
  hero: { person: HallPerson; minutes: number } | null;
  legends: { person: HallPerson; at: string }[];
  /** For a cohort too small to rank. */
  together: { notes: number; rooms: number; messages: number } | null;
  /** Nobody else gets these. */
  you: { minutes: number; streak: number; saves: number };
}
