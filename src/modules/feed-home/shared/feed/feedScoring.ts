import type { FeedChunkInput, ChunkProgress, CohortLearnerState } from './feedEngine.types';

export interface ScoreWeights {
  continuity: number;     // 0.40
  cohortPriority: number; // 0.25
  recency: number;        // 0.15
  scheduleMatch: number;  // 0.15
  freshness: number;      // 0.05
}

export const DEFAULT_WEIGHTS: ScoreWeights = {
  continuity: 0.40,
  cohortPriority: 0.25,
  recency: 0.15,
  scheduleMatch: 0.15,
  freshness: 0.05,
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const FREQUENCY_MULTIPLIERS: Record<string, number> = {
  'Very Often': 1.45,
  'Often': 1.15,
  'Sometimes': 1.0,
  'Rarely': 0.65,
  'Very Rarely': 0.30,
};

export function calculateChunkScore(
  chunk: FeedChunkInput,
  progress: ChunkProgress | undefined,
  cohortState: CohortLearnerState | undefined,
  now: Date,
  weights: ScoreWeights = DEFAULT_WEIGHTS,
  localDayOfWeek?: number,
): { score: number; reason: string } {
  let score = 0;
  let primaryReason = `Study ${chunk.cohortTitle}`;

  // 1. Continuity Score (0 to 1)
  // Higher score for the first incomplete chunk in a lesson/season
  let continuityScore = 0.5;
  if (progress?.status === 'in-progress') {
    continuityScore = 1.0;
    primaryReason = `Resume ${chunk.chunkTitle}`;
  } else if (!progress || progress.status === 'not-started') {
    continuityScore = 0.7;
    primaryReason = `Next up in ${chunk.lessonTitle}`;
  }

  // 2. Cohort Priority Score (0 to 1)
  let priorityScore = 0.5;
  if (cohortState) {
    // priority 1 -> 1.0, priority 2 -> 0.8, etc.
    priorityScore = Math.max(0.2, 1.0 - (cohortState.priority - 1) * 0.2);
  }

  // 3. Recency Score (0 to 1)
  let recencyScore = 0.5;
  if (cohortState?.lastActiveAt) {
    const lastActive = new Date(cohortState.lastActiveAt);
    const diffHours = (now.getTime() - lastActive.getTime()) / (1000 * 3600);
    if (diffHours < 24) recencyScore = 1.0;
    else if (diffHours < 72) recencyScore = 0.7;
    else recencyScore = 0.4;
  }

  // 4. Schedule Match Score (0 to 1)
  let scheduleScore = 0.5;
  if (cohortState?.scheduleDays?.length) {
    const dayIndex = typeof localDayOfWeek === 'number' ? localDayOfWeek : now.getDay();
    const todayName = WEEKDAYS[dayIndex];
    if (cohortState.scheduleDays.includes(todayName)) {
      scheduleScore = 1.0;
    } else {
      scheduleScore = 0.2;
    }
  }

  // 5. Freshness Score (0 to 1)
  let freshnessScore = 0.8;
  if (!progress || progress.status === 'not-started') {
    freshnessScore = 1.0;
  } else if (progress.status === 'skipped') {
    freshnessScore = 0.2;
  }

  // Composite Weighted Score (normalized weights sum to 1.00)
  score =
    continuityScore * weights.continuity +
    priorityScore * weights.cohortPriority +
    recencyScore * weights.recency +
    scheduleScore * weights.scheduleMatch +
    freshnessScore * weights.freshness;

  // Apply user-configured frequency multiplier ("SHOWS UP" slider)
  const freqMult = cohortState?.frequency ? FREQUENCY_MULTIPLIERS[cohortState.frequency] ?? 1.0 : 1.0;
  score = score * freqMult;

  return { score: Math.round(score * 100) / 100, reason: primaryReason };
}

/**
 * Checks if a chunk should be auto-marked as completed when scrolling away prematurely.
 * Threshold: Within the last 15-20 seconds OR >= 85% watched.
 */
export function isEligibleForAutoCompletion(
  watchedSeconds: number,
  totalSeconds: number,
  thresholdSeconds: number = 18,
): boolean {
  if (totalSeconds <= 0) return false;
  const remainingSeconds = totalSeconds - watchedSeconds;
  const percentWatched = watchedSeconds / totalSeconds;

  return remainingSeconds <= thresholdSeconds || percentWatched >= 0.85;
}

const DAY_MS = 86_400_000;
/** So many pieces with real seconds before their lengths say anything about somebody. */
const LENGTH_EVIDENCE = 5;

export interface FeedHistory {
  /** When each cohort was last watched, in ms. */
  lastSeen: Map<string, number>;
  /** The first unfinished piece of every cohort they have watched something in. */
  nextUp: Set<string>;
  /** Mean natural log of the lengths they finish. */
  usualLength?: number;
}

/** What the saved rows say about somebody. Null without any: then the feed is what it always was. */
export function readHistory(chunks: FeedChunkInput[], progress: Record<string, ChunkProgress>): FeedHistory | null {
  const rows = Object.values(progress);
  if (!rows.length) return null;
  const lastSeen = new Map<string, number>();
  for (const row of rows) {
    const at = Date.parse(row.lastWatchedAt ?? '');
    if (at > (lastSeen.get(row.cohortId) ?? 0)) lastSeen.set(row.cohortId, at);
  }

  const next = new Map<string, FeedChunkInput>();
  const place = (chunk: FeedChunkInput) => [chunk.seasonOrder, chunk.lessonOrder, chunk.chunkOrder];
  for (const chunk of chunks) {
    if (!lastSeen.has(chunk.cohortId) || progress[chunk.chunkId]?.status === 'completed') continue;
    const best = next.get(chunk.cohortId);
    const difference = best ? place(chunk).map((value, index) => value - place(best)[index]).find((value) => value !== 0) ?? 0 : -1;
    if (difference < 0) next.set(chunk.cohortId, chunk);
  }

  const measured = rows.filter((row) => (row.sec ?? 0) > 0 && row.totalSeconds > 0);
  const lengths = measured.filter((row) => row.status === 'completed').map((row) => Math.log(row.totalSeconds));
  return {
    lastSeen,
    nextUp: new Set([...next.values()].map((chunk) => chunk.chunkId)),
    ...(measured.length >= LENGTH_EVIDENCE && lengths.length > 0 && { usualLength: lengths.reduce((sum, value) => sum + value, 0) / lengths.length }),
  };
}

/** What somebody did with this piece and its cohort before, between -1.5 and +1.2. */
export function historyScore(chunk: FeedChunkInput, progress: ChunkProgress | undefined, history: FeedHistory | null, now: Date): number {
  if (!history) return 0;
  const daysSince = (at: number) => Math.max(0, now.getTime() - at) / DAY_MS;
  let score = 0;

  const seen = history.lastSeen.get(chunk.cohortId);
  if (seen !== undefined && history.nextUp.has(chunk.chunkId)) score += 0.8 * Math.exp(-daysSince(seen) / 7);

  if (progress?.status === 'in-progress') {
    score += 0.3 + 0.5 * Math.min(1, Math.max(progress.pos ?? 0, progress.watchedSeconds) / Math.max(1, progress.totalSeconds));
  } else if (progress?.status === 'skipped') {
    score -= 1.5 * Math.exp(-daysSince(Date.parse(progress.lastWatchedAt ?? '') || now.getTime()) / 3);
  }

  const length = chunk.endSeconds - chunk.startSeconds;
  if (history.usualLength !== undefined && length > 0) {
    // From +0.25 at their usual length down to -0.25 for something several times shorter or longer.
    score += 0.5 * Math.exp(-((Math.log(length) - history.usualLength) ** 2)) - 0.25;
  }
  return Math.max(-1.5, Math.min(1.2, score));
}

/** A piece goes on where it was left, unless that was right at the start or almost at the end. */
export function resumeSecond(chunk: FeedChunkInput, progress: ChunkProgress | undefined): number | undefined {
  const pos = progress?.status === 'in-progress' ? progress.pos ?? 0 : 0;
  return chunk.lessonType === 'video' && pos >= 10 && pos <= (chunk.endSeconds - chunk.startSeconds) * 0.85 ? pos : undefined;
}
