import { describe, expect, it } from 'vitest';
import { generateFeed } from '../feedEngine';
import { historyScore, readHistory } from '../feedScoring';
import type { ChunkProgress, CohortLearnerState, FeedChunkInput, FeedEngineInput } from '../feedEngine.types';

const NOW = new Date('2026-12-20T12:00:00Z');
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

const piece = (cohortId: string, lesson: number, order: number, seconds = 180): FeedChunkInput => ({
  chunkId: `${cohortId}-${lesson}-${order}`, chunkTitle: 'Piece', chunkOrder: order, chunkDuration: `${seconds}s`, startSeconds: 0, endSeconds: seconds,
  lessonId: `${cohortId}-${lesson}`, lessonTitle: 'Lesson', lessonThumbnail: '', lessonOrder: lesson, lessonType: 'video', lessonVideoId: 'v',
  seasonId: `${cohortId}-s`, seasonTitle: 'Season', seasonOrder: 1, cohortId, cohortTitle: cohortId, cohortCoverImage: '', cohortProvider: '',
  chunkVector: Array.from({ length: 12 }, (_, index) => ((lesson * 3 + order * 5 + index) % 10) / 10),
});
const row = (chunk: FeedChunkInput, status: ChunkProgress['status'], days: number, more: Partial<ChunkProgress> = {}): ChunkProgress => ({
  chunkId: chunk.chunkId, lessonId: chunk.lessonId, cohortId: chunk.cohortId, status, watchedSeconds: 0, totalSeconds: chunk.endSeconds, lastWatchedAt: ago(days), ...more,
});
const rows = (...list: ChunkProgress[]) => Object.fromEntries(list.map((one) => [one.chunkId, one]));
const joined = (cohortId: string, days: number, more: Partial<CohortLearnerState> = {}): CohortLearnerState =>
  ({ cohortId, subscribedAt: ago(days), lastActiveAt: ago(days), dailyGoalMinutes: 20, scheduleDays: ['Mon'], priority: 1, frequency: 'Often', ...more });
const chunksOf = (cohortId: string, lessons = 4) => Array.from({ length: lessons }, (_, index) => [piece(cohortId, index + 1, 1), piece(cohortId, index + 1, 2)]).flat();
const feed = (input: Partial<FeedEngineInput>) => generateFeed({
  allChunks: [], chunkProgress: {}, cohortStates: [], currentTime: NOW, localDayOfWeek: 0, localHour: 12, dailyGoalMinutes: 30, completedTodayMinutes: 0, ...input,
});
const score = (chunk: FeedChunkInput, progress: Record<string, ChunkProgress>, all = [chunk]) =>
  historyScore(chunk, progress[chunk.chunkId], readHistory(all, progress), NOW);

describe('history in the feed', () => {
  it('leaves the feed of somebody without rows exactly as it was', () => {
    const { items } = feed({ allChunks: [...chunksOf('a'), ...chunksOf('b')], cohortStates: [joined('a', 30), joined('b', 30, { priority: 2 })] });
    // Written down from the engine as it was before it knew any history.
    expect(items.map((item) => [item.chunkId, item.matchScore, item.overallFitScore])).toMatchInlineSnapshot(`
      [
        [
          "a-3-1",
          10.49,
          70,
        ],
        [
          "b-3-1",
          10.43,
          70,
        ],
        [
          "a-1-1",
          9.56,
          66,
        ],
        [
          "b-1-1",
          9.5,
          66,
        ],
        [
          "a-4-1",
          9.13,
          65,
        ],
        [
          "b-4-1",
          9.07,
          64,
        ],
        [
          "a-2-1",
          8.85,
          63,
        ],
        [
          "b-2-1",
          8.79,
          63,
        ],
      ]
    `);
  });

  it('goes on with the cohort watched lately, less so every day', () => {
    const [done, next, later] = chunksOf('a');
    const at = (days: number) => score(next, rows(row(done, 'completed', days)), [next, later]);
    expect(at(0)).toBeCloseTo(0.8);
    expect(at(7)).toBeCloseTo(0.8 / Math.E);
    expect(score(later, rows(row(done, 'completed', 0)), [next, later])).toBe(0);
  });

  it('lifts a half-watched piece and lets a swiped-away one come back slowly', () => {
    const chunk = piece('a', 1, 1);
    const half = score(chunk, rows(row(chunk, 'in-progress', 3, { pos: 90 })));
    expect(half).toBeGreaterThan(score(chunk, rows(row(chunk, 'in-progress', 3, { pos: 10 }))));
    expect(half).toBeLessThanOrEqual(1.2);
    const swiped = (days: number) => score(chunk, rows(row(chunk, 'skipped', days)), []);
    expect(swiped(0)).toBeCloseTo(-1.5);
    expect(swiped(3)).toBeCloseTo(-1.5 / Math.E);
    expect(swiped(30)).toBeCloseTo(0, 2);
  });

  it('prefers the lengths they finish, but only once five pieces were really watched', () => {
    const short = piece('b', 1, 1, 120);
    const long = piece('b', 2, 1, 1500);
    const watched = (count: number) => rows(...Array.from({ length: count }, (_, index) => row(piece('a', index + 1, 1, 120), 'completed', 1, { sec: 110 })));
    expect(score(short, watched(4))).toBe(0);
    expect(score(short, watched(5))).toBeCloseTo(0.25);
    expect(score(long, watched(5))).toBeLessThan(-0.2);
    expect(score(long, watched(5))).toBeGreaterThanOrEqual(-0.25);
  });

  it('gives a forgotten cohort one place in five and no more', () => {
    const busy = chunksOf('busy', 12);
    const [first] = busy;
    const states = [joined('busy', 30), joined('old', 30, { frequency: 'Very Rarely', priority: 9 })];
    const allChunks = [...busy.slice(1), ...['x', 'y', 'z'].flatMap((id) => chunksOf(id, 6)), ...chunksOf('old', 6).map((chunk) => ({ ...chunk, chunkVector: new Array(12).fill(0) }))];
    const chunkProgress = rows(row(first, 'completed', 0));
    const places = (cohortStates: CohortLearnerState[]) => feed({ allChunks, chunkProgress, cohortStates, feedSize: 10 }).items.flatMap((item, index) => (item.cohortId === 'old' ? [index] : []));
    expect(places(states)).toEqual([4, 9]);
    expect(places([states[0], { ...states[1], isPaused: true }])).toEqual([]);
    expect(places([states[0], { ...states[1], subscribedAt: ago(2) }])).toEqual([]);
  });

  it('goes on inside a half-watched video, not at its very start or end, and never in a reading', () => {
    const chunk = piece('a', 1, 1, 200);
    const resume = (pos: number, change: Partial<FeedChunkInput> = {}, status: ChunkProgress['status'] = 'in-progress') =>
      feed({ allChunks: [{ ...chunk, ...change }], chunkProgress: rows(row(chunk, status, 1, { pos })) }).items[0].resumeAt;
    expect([resume(9), resume(10), resume(170), resume(171)]).toEqual([undefined, 10, 170, undefined]);
    expect(resume(90, { lessonType: 'reading' })).toBeUndefined();
    expect(resume(90, {}, 'skipped')).toBeUndefined();
  });
});
