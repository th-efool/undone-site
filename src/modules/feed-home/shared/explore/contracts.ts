/** Cache tag for the public cohort list. Cleared by the release route when a cohort goes public. */
export const EXPLORE_CATALOG_TAG = 'explore-catalog';

/** One public cohort, as small as the Explore page can use it. */
export interface ExploreCohort {
  id: string;
  title: string;
  subtitle: string | null;
  /** First 180 characters only. */
  blurb: string | null;
  cover: string | null;
  difficulty: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  primaryTopic: string | null;
  categories: string[];
  tags: string[];
  creator: { name: string; image: string | null } | null;
  learners: number;
  /** Own photos of up to three learners, first to join first. No names. */
  faces: string[];
  /** Every lesson comes from YouTube. */
  youtube: boolean;
  /** YouTube id of the first lesson that has one. */
  video: string | null;
  lessons: number;
  /** Real running time; null when the lessons carry no durations. */
  minutes: number | null;
  /** ISO timestamp. */
  publishedAt: string;
}

/** A short piece of one lesson's video. */
export interface ExploreBite {
  cohortId: string;
  /** The cohort's title. */
  cohort: string;
  title: string;
  /** YouTube id. */
  video: string;
  /** Seconds into the video. */
  start: number;
  end: number;
  /** Where it sits in the cohort, counted from 1. */
  season: number;
  lesson: number;
  chunk: number;
  chunks: number;
}

export interface ExploreCatalog {
  /** Newest first. */
  cohorts: ExploreCohort[];
  /** In playing order: neighbours come from different cohorts. */
  bites: ExploreBite[];
}
