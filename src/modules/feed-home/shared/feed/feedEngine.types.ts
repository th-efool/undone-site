/**
 * Feed Engine Types
 * Defines data shapes for the microlearning feed algorithm and repository.
 */

export interface FeedChunkInput {
  chunkId: string;
  chunkTitle: string;
  chunkOrder: number;
  chunkDuration: string;        // e.g. "5m", "3m 20s", "12 min"
  startSeconds: number;
  endSeconds: number;
  timestampUrl?: string;        // YouTube deep-link with &t=Xs

  lessonId: string;
  lessonTitle: string;
  lessonThumbnail: string;
  lessonVideoId?: string;
  lessonVideoUrl?: string;
  sourceUrl?: string;
  totalChunksInLesson?: number;
  totalLessonsInSeason?: number;
  totalVideos?: number;
  lessonOrder: number;
  lessonType: string;           // 'video' | 'reading' | 'assignment'
  content?: FeedReadingContent;

  seasonId: string;
  seasonTitle: string;
  seasonOrder: number;

  cohortId: string;
  cohortTitle: string;
  cohortCoverImage: string;
  cohortProvider: string;       // creator name

  isStrictlyLinear?: boolean;   // if true, sequential gating is strictly enforced
  isKeyConcept?: boolean;       // core foundational concept flag
  rating?: number;              // how good the creator finds it, 0 to 5; 3 changes nothing
  importanceWeight?: number;    // 0 to 1; 0.5 changes nothing
  chunkVector?: number[];       // 12D micro vector
  fullLessonVector?: number[];  // 12D macro vector
}

export type ChunkStatus = 'not-started' | 'in-progress' | 'completed' | 'skipped';

export interface ChunkProgress {
  chunkId: string;
  lessonId: string;
  cohortId: string;
  status: ChunkStatus;
  watchedSeconds: number;
  totalSeconds: number;
  sec?: number;                  // real seconds seen
  pos?: number;                  // furthest second reached, from the start of the piece
  lastWatchedAt?: string;        // ISO string
  bookmarked?: boolean;
  notes?: string;
}

export interface CohortLearnerState {
  cohortId: string;
  subscribedAt: string;
  lastActiveAt: string;
  dailyGoalMinutes: number;
  scheduleDays: string[];        // ['Mon', 'Wed', 'Fri']
  priority: number;              // 1 = highest
  frequency?: 'Very Rarely' | 'Rarely' | 'Sometimes' | 'Often' | 'Very Often';
  orderStyle?: 'Sequential' | 'Semantic Randomize' | 'Randomize';
  isPaused?: boolean;
  pausedUntil?: string;
  pausedReason?: string;
}

export interface FeedEngineInput {
  allChunks: FeedChunkInput[];
  chunkProgress: Record<string, ChunkProgress>;
  cohortStates: CohortLearnerState[];
  currentTime: Date;
  localDayOfWeek?: number;
  localHour?: number;
  dailyGoalMinutes: number;
  completedTodayMinutes: number;
  feedSize?: number;              // default 20
  activeChannel?: string;         // 'spark' | 'explore' | 'build' | 'listen' | 'deep_dive' | 'quick' | 'default'
  channelSliderValues?: Record<string, number>;
  rawStringPrefs?: Record<string, string>;
  searchQuery?: string;
  targetQueryVector?: number[];   // 12D target vector
  cohortVectorMap?: Record<string, { fullVector: number[]; isStrictlyLinear: boolean }>;
  chunkVectorMap?: Record<string, number[]>;
  requestedCohortId?: string;
  requestedLessonId?: string;
  requestedChunkId?: string;
  excludedChunkIds?: ReadonlySet<string>;
  targetLimit?: number;
}

export interface FeedItem {
  chunkId: string;
  chunkTitle: string;
  chunkOrder: number;
  chunkDuration: string;
  startSeconds: number;
  endSeconds: number;
  lessonId: string;
  cohortId: string;
  lessonTitle: string;
  cohortTitle: string;
  lessonThumbnail?: string;
  lessonVideoId?: string;
  lessonVideoUrl?: string;
  sourceUrl?: string;
  lessonType?: string;
  content?: FeedReadingContent;
  totalChunksInLesson?: number;   // total chunks in this lesson, for "Chunk X / Y" display
  matchScore: number;
  matchReason?: string;
  // Lesson/season position metadata for UI display (S{seasonOrder} V{lessonOrder}/{totalLessonsInSeason})
  lessonOrder?: number;
  seasonOrder?: number;
  seasonId?: string;
  seasonTitle?: string;
  totalLessonsInSeason?: number;
  totalVideos?: number;
  cohortProvider?: string;
  channelFitScore?: number;       // 0-100 percentage fit to active channel
  overallFitScore?: number;       // 0-100 percentage fit overall (curriculum & learner profile)
  resumeAt?: number;              // half-watched video: go on from this second of the piece
}

/** Inert retained text and explicit provenance; never rendered as model-generated HTML. */
export interface FeedReadingContent {
  text: string;
  contentOrigin?: 'user' | 'external' | 'ai';
  limitations: string[];
  durationMethod?: 'source' | 'reading_estimate' | 'model_estimate';
}

export interface FeedEngineOutput {
  items: FeedItem[];
  totalAvailable: number;
  dailyGoalProgress: {
    current: number;
    target: number;
    percent: number;
  };
  stats: {
    cohortsCovered: number;
    chunksRemaining: number;
    estimatedMinutes: number;
  };
  hasMore?: boolean;
}
