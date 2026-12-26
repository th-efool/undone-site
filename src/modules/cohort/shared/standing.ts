/** How far somebody is in a cohort. Only published lessons that have pieces are in it. */
export type CohortStanding = {
  /** `next` is the first unfinished piece of that lesson, null once it is done. */
  lessons: Record<string, { done: number; total: number; next: string | null }>;
  /** The piece finished last. */
  last: { lessonId: string; chunkId: string; at: string } | null;
  /** Where to go on: the lesson of `last`, or the next unfinished one after it, starting over at the top. Null when all is done. */
  next: { lessonId: string; chunkId: string } | null;
  finished: boolean;
};
