import type { ReactNode } from 'react';

export type Weekday = 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';

export interface ProgressInfo {
  current: number;
  target: number;
  unit: string;
  percent: number;
  color?: string;
}

export interface GoalSummary {
  id: string;
  title: string;
  value: string;
  helperText?: string;
  helperTone?: 'brand' | 'success';
  icon: ReactNode;
  iconTone: 'brand' | 'orange' | 'green';
  progress?: ProgressInfo;
  trendPath?: string;
}

export interface LearningSchedule {
  days: Weekday[];
  label: string;
}

export interface ActiveCohort {
  id: string;
  cohortId?: string;
  rank: number;
  title: string;
  provider: string;
  memberCount?: number;
  thumbnail: string;
  minutesToday: number;
  dailyGoalMinutes: number;
  progressPercent: number;
  lessonsDone?: number;
  lessonsTotal?: number;
  schedule: LearningSchedule;
  featured?: boolean;
  isPaused?: boolean;
  pausedUntil?: string;
  pausedReason?: string;
  resumeLabel?: string;
  frequency?: 'Very Often' | 'Often' | 'Sometimes' | 'Rarely' | 'Very Rarely';
  orderStyle?: 'Sequential' | 'Semantic Randomize' | 'Randomize';
  /** When the learner last learned from this cohort. */
  lastLearnedAt?: string;
}

export interface PausedCohort extends Omit<ActiveCohort, 'rank'> {
  rank?: number;
  isPaused?: boolean;
  pausedUntil?: string;
  pausedReason?: string;
  resumeLabel: string;
}

export interface CompletedCourse {
  id: string;
  cohortId?: string;
  title: string;
  thumbnail: string;
  completedLabel: string;
  progressPercent: number;
}

export interface JourneySeason {
  label: string;
  title: string;
  done: number;
  total: number;
  state: 'finished' | 'open' | 'next';
  lessons?: Array<{ title: string; done: boolean; pieces?: { done: number; total: number } }>;
  moreLessons?: number;
}

export interface CohortJourney {
  id: string;
  title: string;
  thumbnail: string;
  seasons: JourneySeason[];
  moreSeasons: number;
}

export interface HomeProgress {
  seconds: number;
  days: number;
  lessons: number;
  pieces: number;
  startedAt: string | null;
  lastLearnedAt: string | null;
  /** When this was read, so the page and its server copy agree on what day it is. */
  now: string;
  /** Share of everything learned by each evenly spaced moment since the start, 0 to 1. */
  hill: number[];
  journeys: CohortJourney[];
}

export interface PauseOption {
  id: string;
  label: string;
  days?: number;
}

export interface HomeHeroContent {
  title: string;
  subtitle: string;
  actionLabel: string;
}

export interface HomeSectionContent {
  title: string;
  subtitle?: string;
}

export interface HomeModel {
  hero: HomeHeroContent;
  sections: {
    activeCohorts: HomeSectionContent;
    continueLater: HomeSectionContent;
    recentlyCompleted: HomeSectionContent;
  };
  searchPlaceholder: string;
  summaries: GoalSummary[];
  activeCohorts: ActiveCohort[];
  continueLater: PausedCohort[];
  recentlyCompleted: CompletedCourse[];
  pauseOptions: PauseOption[];
}
