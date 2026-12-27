import { describe, expect, it } from 'vitest';
import { generateFeed, type FeedEngineInput } from '@/src/modules/feed-home/shared/feed';
import { FRONT, MOMENTS, PIECES, fitting, places, turnTo, type Moment, type Piece } from '../pieces';

/** The twelve qualities, in the engine's own order. */
const qualities = (p: Piece) => [p.hard, 0.3, p.eyes, 0.45, p.leans, p.odd, (p.hard + p.odd) / 2, p.minutes <= 5 ? 0.75 : 0.45, p.hard * 0.9, 0.35, p.odd * 0.9, p.lively];

function ask(moment: Moment, channel: string, done: number[]): number[] {
  const input: FeedEngineInput = {
    allChunks: PIECES.map((piece, index) => ({
      chunkId: String(index), chunkTitle: piece.title, chunkOrder: index, chunkDuration: `${piece.minutes}m`, startSeconds: 0, endSeconds: piece.minutes * 60,
      lessonId: piece.from, lessonTitle: piece.from, lessonThumbnail: '', lessonOrder: 1, lessonType: 'video', seasonId: 's', seasonTitle: '', seasonOrder: 1,
      cohortId: 'c', cohortTitle: 'Space', cohortCoverImage: '', cohortProvider: '', isStrictlyLinear: false, chunkVector: qualities(piece),
    })),
    chunkProgress: Object.fromEntries(done.map((index) => [index, { chunkId: String(index), lessonId: '', cohortId: 'c', status: 'completed', watchedSeconds: 1, totalSeconds: 1 }])),
    cohortStates: [], currentTime: new Date('2026-01-05T12:00:00'), localHour: moment.hour, localDayOfWeek: 1, dailyGoalMinutes: 20, completedTodayMinutes: 0, feedSize: 20, activeChannel: channel,
  };
  return generateFeed(input).items.map((item) => Number(item.chunkId));
}

describe('the pieces around her', () => {
  it.each(MOMENTS)('stand where the real feed engine puts them: $name', (moment) => {
    expect([ask(moment, 'default', []), ask(moment, moment.channel, []), ask(moment, moment.channel, moment.done)]).toEqual(moment.orders);
  });

  it.each(MOMENTS)('is the only one left when every reason is told, and each reason counts: $name', (moment) => {
    const left = moment.why.map((_, index) => fitting(moment, index + 1).filter(Boolean).length);
    expect(fitting(moment, 0).every(Boolean)).toBe(true);
    [PIECES.length, ...left].reduce((before, after) => { expect(after).toBeLessThan(before); return after; });
    expect(fitting(moment, moment.why.length).flatMap((fits, index) => (fits ? [index] : []))).toEqual([moment.orders[2][0]]);
  });

  it('gives every piece its own seat', () => {
    for (const moment of MOMENTS) {
      expect(new Set(places(moment).map(({ ring, angle }) => `${ring}:${angle}`)).size).toBe(PIECES.length);
    }
  });

  it('turns until the picked one is in front of her', () => {
    for (const moment of MOMENTS) {
      const piece = moment.orders[2][0];
      for (const angle of [0, 47, 359, 1234]) {
        const by = turnTo(moment, piece, angle);
        expect((places(moment)[piece].angle + angle + by) % 360).toBeCloseTo(FRONT);
        expect(by).toBeGreaterThanOrEqual(120);
        expect(by).toBeLessThan(480);
      }
    }
  });
});
