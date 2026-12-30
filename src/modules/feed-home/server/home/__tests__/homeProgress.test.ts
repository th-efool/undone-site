import { describe, expect, it } from 'vitest';
import { summariseProgress, whatWasLearned, type JourneyCohort, type ProgressRecord } from '../homeProgress';

const at = (day: number) => new Date(Date.UTC(2026, 11, day, 12)).toISOString();
const record = (cohortId: string, lessonId: string, day: number, extra: Partial<ProgressRecord> = {}): ProgressRecord => ({
  cohortId, lessonId, status: 'COMPLETED', watchedSeconds: 300, totalSeconds: 300, completedAt: at(day), lastWatchedAt: at(day), ...extra,
});
const cohort: JourneyCohort = { id: 'c', title: 'c', seasons: [{ title: 'Season 1: Basics', lessons: [
  { id: 'a', title: 'Paint a hill | Beginner tutorial', names: { a1: 'The first brush', a2: 'Part 2' } },
  { id: 'b', title: 'Clouds', names: { b1: 'Soft edges' } },
] }] };

describe('whatWasLearned', () => {
  it('names the finished pieces, newest first', () => {
    const learned = whatWasLearned(cohort, [record('c', 'a', 1, { chunkId: 'a1' }), record('c', 'b', 3, { chunkId: 'b1' }), record('c', 'b', 4, { chunkId: 'b2', status: 'IN_PROGRESS', completedAt: undefined })]);
    expect(learned.pieces).toBe(2);
    expect(learned.recent.map(({ title }) => title)).toEqual(['Soft edges', 'The first brush']);
  });
  it('uses the lesson when a piece has no name worth reading', () => {
    expect(whatWasLearned(cohort, [record('c', 'a', 1, { chunkId: 'a2' })]).recent[0].title).toContain('Paint a hill');
  });
  it('counts the last seven days by when a piece was first finished', () => {
    const records = [record('c', 'a', 1, { chunkId: 'a1', lastWatchedAt: at(19) }), record('c', 'a', 14, { chunkId: 'a2' }), record('c', 'b', 19, { chunkId: 'b1' })];
    expect(whatWasLearned(cohort, records, new Date(at(20)))).toMatchObject({ pieces: 3, week: 2 });
  });
  it('is as far as the pieces of the season learned from last', () => {
    const two: JourneyCohort = { ...cohort, seasons: [...cohort.seasons, { title: 'Two', lessons: [{ id: 'z', names: { z1: '', z2: '', z3: '' } }, { id: 'old', done: true }] }] };
    expect(whatWasLearned(cohort, [record('c', 'a', 1, { chunkId: 'a1' }), record('c', 'a', 1, { chunkId: 'gone' })]).inSeason).toEqual({ done: 1 / 3 });
    expect(whatWasLearned(two, [record('c', 'a', 1, { chunkId: 'a1' }), record('c', 'z', 2, { chunkId: 'z2' })]).inSeason).toEqual({ done: 0.5, number: 2 });
    expect(whatWasLearned(two, []).inSeason).toEqual({ done: 0, number: 1 });
  });
  it('is empty before the first piece', () => {
    expect(whatWasLearned(cohort, [])).toMatchObject({ pieces: 0, recent: [] });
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
