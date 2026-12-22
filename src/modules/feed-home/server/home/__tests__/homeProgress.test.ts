import { describe, expect, it } from 'vitest';
import { buildJourney, pickJourneys, summariseProgress, type JourneyCohort, type ProgressRecord } from '../homeProgress';

const at = (day: number) => new Date(Date.UTC(2026, 11, day, 12)).toISOString();
const record = (cohortId: string, lessonId: string, day: number, extra: Partial<ProgressRecord> = {}): ProgressRecord => ({
  cohortId, lessonId, status: 'COMPLETED', watchedSeconds: 300, totalSeconds: 300, completedAt: at(day), lastWatchedAt: at(day), ...extra,
});
const lesson = (id: string, done = false, title = id) => ({ id, title, done, pieces: 3 });
const cohort = (id: string, seasons: JourneyCohort['seasons']): JourneyCohort => ({ id, title: id, thumbnail: '/x.webp', seasons });

describe('pickJourneys', () => {
  it('shows only the three cohorts learned from most recently, however many are followed', () => {
    const cohorts = Array.from({ length: 10 }, (_, i) => cohort(`c${i}`, [{ title: 'One', lessons: [lesson(`l${i}`, true), lesson(`m${i}`)] }]));
    const records = cohorts.map((_, i) => record(`c${i}`, `l${i}`, i + 1));
    expect(pickJourneys(cohorts, records).map((journey) => journey.id)).toEqual(['c9', 'c8', 'c7']);
  });

  it('leaves out cohorts where nothing is finished yet', () => {
    const cohorts = [cohort('opened', [{ title: 'One', lessons: [lesson('a')] }]), cohort('new', [{ title: 'One', lessons: [lesson('b')] }])];
    expect(pickJourneys(cohorts, [record('opened', 'a', 2, { status: 'IN_PROGRESS', completedAt: undefined })])).toEqual([]);
  });
});

describe('buildJourney', () => {
  it('folds a long cohort to finished seasons, the current one and the next', () => {
    const seasons = Array.from({ length: 8 }, (_, s) => ({
      title: `Season ${s + 1}: Part ${s + 1}`,
      lessons: Array.from({ length: 7 }, (_, l) => lesson(`s${s}l${l}`, s < 3 || (s === 3 && l < 4), `Lesson ${s}.${l}`)),
    }));
    const journey = buildJourney(cohort('long', seasons), [record('long', 's3l3', 9)]);

    expect(journey.seasons.map((season) => [season.label, season.state])).toEqual([
      ['3 seasons', 'finished'], ['Season 4', 'open'], ['Season 5', 'next'],
    ]);
    expect(journey.seasons[0].title).toBe('Part 1, Part 2, Part 3');
    expect(journey.moreSeasons).toBe(3);
    const open = journey.seasons[1];
    expect([open.done, open.total, open.moreLessons]).toEqual([4, 7, 4]);
    expect(open.lessons?.map((item) => [item.title, item.done])).toEqual([['Lesson 3.3', true], ['Lesson 3.4', false], ['Lesson 3.5', false]]);
  });

  it('opens the season touched last, because the feed can jump ahead', () => {
    const journey = buildJourney(cohort('c', [
      { title: 'A', lessons: [lesson('a1'), lesson('a2')] },
      { title: 'B', lessons: [lesson('b1', true), lesson('b2')] },
    ]), [record('c', 'b1', 5)]);
    expect(journey.seasons.map((season) => [season.label, season.state])).toEqual([['Season 2', 'open'], ['Season 1', 'next']]);
  });

  it('cleans imported titles, tells repeats apart and counts pieces of a half-finished lesson', () => {
    const journey = buildJourney(cohort('c', [{
      title: 'Season 1: Basics',
      lessons: [lesson('a', true, 'Paint a hill | Beginner tutorial'), lesson('b', false, 'Paint a hill'), lesson('c', false, 'This one is cut...')],
    }]), [record('c', 'a', 2), record('c', 'b', 3)]);
    expect(journey.seasons[0].title).toBe('Basics');
    expect(journey.seasons[0].lessons).toEqual([
      { title: 'Paint a hill, part 1', done: true },
      { title: 'Paint a hill, part 2', done: false, pieces: { done: 1, total: 3 } },
      { title: 'This one is cut', done: false },
    ]);
  });
});

describe('summariseProgress', () => {
  it('adds up real time, days and pieces, and never counts a rewatch twice', () => {
    const summary = summariseProgress([
      record('a', 'l', 1), record('a', 'l', 1, { watchedSeconds: 9000 }),
      record('left-cohort', 'x', 4, { status: 'IN_PROGRESS', completedAt: undefined, watchedSeconds: 60 }),
      record('a', 'l', 5, { status: 'NOT_STARTED', completedAt: undefined, watchedSeconds: 0 }),
    ], 2, new Date(at(9)));
    expect(summary).toMatchObject({ seconds: 660, days: 2, pieces: 2, lessons: 2, startedAt: at(1) });
    expect(summary.hill).toHaveLength(8);
    expect(summary.hill.at(-1)).toBe(1);
    expect(summary.hill.every((share, i, all) => i === 0 || share >= all[i - 1])).toBe(true);
  });

  it('is empty for someone who has not started', () => {
    expect(summariseProgress([], 0, new Date(at(1)))).toEqual({ seconds: 0, days: 0, pieces: 0, lessons: 0, startedAt: null, lastLearnedAt: null, now: at(1), hill: [] });
  });
});
