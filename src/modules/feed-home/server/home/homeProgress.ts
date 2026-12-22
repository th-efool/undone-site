import type {
  CohortJourney,
  HomeProgress,
  JourneySeason,
} from '@/src/modules/feed-home/client/home/models/home';

/** Home shows this many cohorts under "How far you've come", however many the learner follows. */
export const MAX_JOURNEYS = 3;
const MAX_LESSONS = 3;
const HILL_POINTS = 8;

export type ProgressRecord = {
  cohortId: string;
  lessonId: string;
  status: string;
  watchedSeconds?: number;
  totalSeconds?: number;
  lastWatchedAt?: Date | string;
  completedAt?: Date | string;
};

export type JourneyLesson = { id: string; title?: string; done: boolean; pieces: number };
export type JourneyCohort = {
  id: string;
  title: string;
  thumbnail: string;
  seasons: Array<{ title?: string; lessons: JourneyLesson[] }>;
};

const time = (value?: Date | string) => {
  const ms = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(ms) ? ms : 0;
};
const touchedAt = (record: ProgressRecord) => Math.max(time(record.completedAt), time(record.lastWatchedAt));

/** What the learner has done in total, including cohorts they have since left: it only ever rises. */
export function summariseProgress(records: ProgressRecord[], lessons: number, now: Date): Omit<HomeProgress, 'journeys'> {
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

const cleanSeason = (title = '') => title.replace(/^season\s*\d+\s*[:.–—-]\s*/i, '').trim() || title;
const cleanLesson = (title = '') => title.replace(/\s+\|\s.*$/, '').replace(/\s*(\.{3}|…)$/, '').trim() || title;

/** Imported cohorts repeat lesson names, so repeats become "part 1", "part 2". */
function lessonTitles(lessons: JourneyLesson[]) {
  const names = lessons.map((lesson) => cleanLesson(lesson.title));
  const seen = new Map<string, number>();
  return names.map((name) => {
    if (names.filter((other) => other === name).length < 2) return name;
    const part = (seen.get(name) ?? 0) + 1;
    seen.set(name, part);
    return `${name}, part ${part}`;
  });
}

/** Finished seasons in one line, the season being learned opened up, and the next one named. */
export function buildJourney(cohort: JourneyCohort, records: ProgressRecord[]): CohortJourney {
  const lessonTouched = new Map<string, number>();
  const piecesDone = new Map<string, number>();
  for (const record of records) {
    if (record.cohortId !== cohort.id) continue;
    lessonTouched.set(record.lessonId, Math.max(lessonTouched.get(record.lessonId) ?? 0, touchedAt(record)));
    if (record.status === 'COMPLETED') piecesDone.set(record.lessonId, (piecesDone.get(record.lessonId) ?? 0) + 1);
  }

  const seasons = cohort.seasons
    .filter((season) => season.lessons.length > 0)
    .map((season, index) => ({
      number: index + 1,
      title: cleanSeason(season.title),
      lessons: season.lessons,
      total: season.lessons.length,
      done: season.lessons.filter((lesson) => lesson.done).length,
      touched: Math.max(...season.lessons.map((lesson) => lessonTouched.get(lesson.id) ?? 0)),
    }));
  const finished = seasons.filter((season) => season.done === season.total);
  const unfinished = seasons.filter((season) => season.done < season.total);
  // The feed may jump ahead, so open the season touched last and not simply the first unfinished one.
  const open = unfinished.reduce<(typeof seasons)[number] | undefined>(
    (best, season) => (!best || season.touched > best.touched ? season : best), undefined);
  const next = unfinished.find((season) => open && season.number > open.number)
    ?? unfinished.find((season) => season !== open);

  const shown: JourneySeason[] = [];
  if (finished.length > 0) {
    shown.push({
      label: finished.length === 1 ? `Season ${finished[0].number}` : `${finished.length} seasons`,
      title: finished.map((season) => season.title).join(', '),
      done: finished.length,
      total: finished.length,
      state: 'finished',
    });
  }
  if (open) {
    const titles = lessonTitles(open.lessons);
    const current = open.lessons.findIndex((lesson) => !lesson.done);
    const start = Math.max(0, Math.min(current - 1, open.total - MAX_LESSONS));
    shown.push({
      label: `Season ${open.number}`,
      title: open.title,
      done: open.done,
      total: open.total,
      state: 'open',
      moreLessons: Math.max(0, open.total - MAX_LESSONS),
      lessons: open.lessons.slice(start, start + MAX_LESSONS).map((lesson, index) => {
        const pieces = Math.min(piecesDone.get(lesson.id) ?? 0, lesson.pieces);
        return {
          title: titles[start + index],
          done: lesson.done,
          ...(!lesson.done && pieces > 0 && { pieces: { done: pieces, total: lesson.pieces } }),
        };
      }),
    });
  }
  if (next) {
    shown.push({ label: `Season ${next.number}`, title: next.title, done: next.done, total: next.total, state: 'next' });
  }
  return {
    id: cohort.id,
    title: cohort.title,
    thumbnail: cohort.thumbnail,
    seasons: shown,
    moreSeasons: Math.max(0, unfinished.length - 2),
  };
}

/** The few cohorts worth showing: something finished in them, most recently learned from first. */
export function pickJourneys(cohorts: JourneyCohort[], records: ProgressRecord[]): CohortJourney[] {
  const lastTouched = lastTouchedByCohort(records);
  const withProgress = new Set(records.filter((record) => record.status === 'COMPLETED').map((record) => record.cohortId));
  return cohorts
    .filter((cohort) => withProgress.has(cohort.id) || cohort.seasons.some((season) => season.lessons.some((lesson) => lesson.done)))
    .sort((a, b) => (lastTouched.get(b.id) ?? 0) - (lastTouched.get(a.id) ?? 0))
    .slice(0, MAX_JOURNEYS)
    .map((cohort) => buildJourney(cohort, records));
}

export function lastTouchedByCohort(records: ProgressRecord[]) {
  const latest = new Map<string, number>();
  for (const record of records) {
    latest.set(record.cohortId, Math.max(latest.get(record.cohortId) ?? 0, touchedAt(record)));
  }
  return latest;
}
