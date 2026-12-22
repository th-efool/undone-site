/** A cohort the learner has finished at least one moment of. */
export interface Trip {
  cohortId: string;
  title: string;
  primaryTopic: string | null;
  categories: string[];
  tags: string[];
  /** Lessons. */
  done: number;
  total: number;
  /** ISO timestamp of the last piece; null until every lesson is done. */
  finishedAt: string | null;
}
