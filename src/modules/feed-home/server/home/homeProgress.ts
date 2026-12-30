import type { HomeProgress, Learned } from '@/src/modules/feed-home/client/home/models/home';
import { cleanLesson, cleanSeason } from '@/src/modules/cohort/shared/titles';

/** So many finished pieces are sent by name; each is a ring of its own. Older ones only count. */
export const RECENT = 24;
const HILL_POINTS = 8;
const WEEK = 7 * 86_400_000;

export type ProgressRecord = {
  chunkId?: string;
  cohortId: string;
  lessonId: string;
  status: string;
  watchedSeconds?: number;
  totalSeconds?: number;
  lastWatchedAt?: Date | string;
  completedAt?: Date | string;
};

export type JourneyLesson = { id: string; title?: string; done?: boolean; /** The pieces' own names, by id. */ names?: Record<string, string> };
export type JourneyCohort = {
  id: string;
  title: string;
  seasons: Array<{ title?: string; lessons: JourneyLesson[] }>;
};

const time = (value?: Date | string) => {
  const ms = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(ms) ? ms : 0;
};
const touchedAt = (record: ProgressRecord) => Math.max(time(record.completedAt), time(record.lastWatchedAt));

/** What the learner has done in total, including cohorts they have since left: it only ever rises. */
export function summariseProgress(records: ProgressRecord[], lessons: number, now: Date): HomeProgress {
  const learned = records
    .map((record) => {
      const watched = Math.max(0, record.watchedSeconds ?? 0);
      return {
        at: time(record.completedAt) || time(record.lastWatchedAt),
        done: record.status === 'COMPLETED',
        // Rewatching does not count twice.
        seconds: record.totalSeconds ? Math.min(watched, record.totalSeconds) : watched,
      };
    })
    .filter((record) => record.at > 0 && (record.done || record.seconds > 0));

  const seconds = Math.round(learned.reduce((sum, record) => sum + record.seconds, 0));
  const first = learned.length ? Math.min(...learned.map((record) => record.at)) : 0;
  const span = now.getTime() - first;
  const weight = (record: (typeof learned)[number]) => (seconds > 0 ? record.seconds : 1);
  const total = learned.reduce((sum, record) => sum + weight(record), 0);

  return {
    seconds,
    lessons,
    pieces: learned.filter((record) => record.done).length,
    days: new Set(learned.map((record) => new Date(record.at).toISOString().slice(0, 10))).size,
    startedAt: first ? new Date(first).toISOString() : null,
    lastLearnedAt: learned.length ? new Date(Math.max(...learned.map((record) => record.at))).toISOString() : null,
    now: now.toISOString(),
    hill: total === 0 ? [] : Array.from({ length: HILL_POINTS }, (_, index) => {
      const until = first + (span * (index + 1)) / HILL_POINTS;
      const part = learned.reduce((sum, record) => sum + (record.at <= until ? weight(record) : 0), 0);
      return index === HILL_POINTS - 1 ? 1 : part / total;
    }),
  };
}

const DULL = /^(part|piece|moment|chunk|clip|segment|section|lesson|chapter|video|episode|season|introduction|intro|outro|recap|summary|overview|conclusion)?[\s\d:.#-]*$/i;
const firstTelling = (...names: string[]) => names.find((name) => name && !DULL.test(name)) ?? names[names.length - 1];

/** Counted in pieces; a lesson from before there were pieces counts as one. */
function shareDone(season: JourneyCohort['seasons'][number], finished: ProgressRecord[]) {
  const done = new Set(finished.map((record) => `${record.lessonId}/${record.chunkId}`));
  const all = season.lessons.flatMap((lesson) => {
    const pieces = Object.keys(lesson.names ?? {});
    return pieces.length ? pieces.map((piece) => done.has(`${lesson.id}/${piece}`)) : [!!lesson.done];
  });
  return all.length ? all.filter(Boolean).length / all.length : 0;
}

/** What somebody learned in one cohort, told in the names of the pieces they finished. */
export function whatWasLearned(cohort: JourneyCohort, records: ProgressRecord[], today = new Date()): Learned {
  const where = new Map(cohort.seasons.flatMap((season) => season.lessons.map((lesson) => [lesson.id, { season, lesson }] as const)));
  const mine = records.filter((record) => record.cohortId === cohort.id);
  const finished = mine.filter((record) => record.status === 'COMPLETED').sort((a, b) => touchedAt(b) - touchedAt(a));
  const latest = mine.reduce<ProgressRecord | undefined>((best, record) => (where.has(record.lessonId) && (!best || touchedAt(record) > touchedAt(best)) ? record : best), undefined);
  const now = latest ? where.get(latest.lessonId)!.season : cohort.seasons.find((season) => season.lessons.length > 0);
  // Watching an old one again does not make it new.
  const weekAgo = today.getTime() - WEEK;
  return {
    pieces: finished.length,
    week: finished.filter((record) => (time(record.completedAt) || time(record.lastWatchedAt)) > weekAgo).length,
    seconds: Math.round(mine.reduce((sum, record) => sum + Math.min(record.watchedSeconds ?? 0, record.totalSeconds || Infinity), 0)),
    ...(now && { inSeason: { done: shareDone(now, finished), ...(cohort.seasons.length > 1 && { number: cohort.seasons.indexOf(now) + 1 }) } }),
    recent: finished.slice(0, RECENT).map((record) => {
      const place = where.get(record.lessonId);
      return {
        title: firstTelling(cleanLesson(place?.lesson.names?.[record.chunkId ?? '']), cleanLesson(place?.lesson.title), cleanSeason(place?.season.title), cohort.title),
        lesson: record.lessonId,
        at: new Date(touchedAt(record)).toISOString(),
      };
    }),
  };
}

export function lastTouchedByCohort(records: ProgressRecord[]) {
  const latest = new Map<string, number>();
  for (const record of records) {
    latest.set(record.cohortId, Math.max(latest.get(record.cohortId) ?? 0, touchedAt(record)));
  }
  return latest;
}
